// Package store keeps the service's state in one SQLite file: the issued
// addresses, the cumulative totals the app credits from, every transaction
// the service signs, and the alerts the app forwards.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math/big"
	"time"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT OR IGNORE INTO meta (key, value) VALUES ('seq', '0');
CREATE TABLE IF NOT EXISTS addresses (
	user_id    INTEGER PRIMARY KEY,
	address    TEXT NOT NULL UNIQUE,
	created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tron_addresses (
	user_id INTEGER PRIMARY KEY,
	address TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS webhooks (
	network     TEXT PRIMARY KEY,
	id          TEXT NOT NULL,
	signing_key TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hooked (
	network TEXT NOT NULL,
	user_id INTEGER NOT NULL,
	PRIMARY KEY (network, user_id)
);
CREATE TABLE IF NOT EXISTS totals (
	user_id    INTEGER NOT NULL,
	network    TEXT NOT NULL,
	token      TEXT NOT NULL,
	received   TEXT NOT NULL,
	balance    TEXT NOT NULL,
	block      INTEGER NOT NULL,
	block_hash TEXT NOT NULL,
	time       INTEGER NOT NULL,
	seq        INTEGER NOT NULL,
	PRIMARY KEY (user_id, network, token)
);
CREATE INDEX IF NOT EXISTS totals_seq ON totals (seq);
CREATE TABLE IF NOT EXISTS alerts (
	seq   INTEGER PRIMARY KEY,
	level TEXT NOT NULL,
	text  TEXT NOT NULL,
	time  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sweeps (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	network    TEXT NOT NULL,
	user_id    INTEGER NOT NULL,
	token      TEXT NOT NULL,
	amount     TEXT NOT NULL,
	nonce      INTEGER NOT NULL,
	tx_hash    TEXT NOT NULL UNIQUE,
	raw        TEXT NOT NULL,
	state      TEXT NOT NULL,
	block      INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sweeps_user ON sweeps (network, user_id);
CREATE TABLE IF NOT EXISTS gas_topups (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	network    TEXT NOT NULL,
	user_id    INTEGER NOT NULL,
	value      TEXT NOT NULL,
	nonce      INTEGER NOT NULL,
	tx_hash    TEXT NOT NULL UNIQUE,
	raw        TEXT NOT NULL,
	state      TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gas_topups_user ON gas_topups (network, user_id);
CREATE TABLE IF NOT EXISTS transfers (
	network   TEXT NOT NULL,
	tx_hash   TEXT NOT NULL,
	log_index INTEGER NOT NULL,
	user_id   INTEGER NOT NULL,
	token     TEXT NOT NULL,
	amount    TEXT NOT NULL,
	block     INTEGER NOT NULL,
	seen_at   INTEGER NOT NULL,
	PRIMARY KEY (network, tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS transfers_user ON transfers (user_id, seen_at);
`

// Sweep and gas top-up states.
const (
	// Sent is written before the transaction is broadcast; it may or may
	// not have reached the chain.
	Sent = "sent"
	// Mined: the transaction succeeded in a block; a sweep's amount left
	// the address there.
	Mined = "mined"
	// Reverted: mined but failed; the nonce is used, nothing moved.
	Reverted = "reverted"
	// Dropped: another transaction took the nonce.
	Dropped = "dropped"
	// Stale: a gas top-up the node no longer knew of; it may still land.
	Stale = "stale"
)

// Store is the service's database. One connection serializes every write.
type Store struct {
	db  *sql.DB
	now func() time.Time
}

// Open opens or creates the database at path.
func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=journal_mode(WAL)&_pragma=synchronous(FULL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, fmt.Errorf("schema: %w", err)
	}
	return &Store{db: db, now: time.Now}, nil
}

// Backup writes a consistent copy of the database to path, which must not
// exist yet. Writes wait while it runs.
func (s *Store) Backup(ctx context.Context, path string) error {
	_, err := s.db.ExecContext(ctx, `VACUUM INTO ?`, path)
	return err
}

// SetClock replaces the clock the store stamps rows with.
func (s *Store) SetClock(now func() time.Time) { s.now = now }

// Close closes the database.
func (s *Store) Close() error { return s.db.Close() }

func nextSeq(ctx context.Context, tx *sql.Tx) (int64, error) {
	var seq int64
	err := tx.QueryRowContext(ctx, `UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'seq' RETURNING CAST(value AS INTEGER)`).Scan(&seq)
	return seq, err
}

func bigOf(s string) (*big.Int, error) {
	v, ok := new(big.Int).SetString(s, 10)
	if !ok || v.Sign() < 0 {
		return nil, fmt.Errorf("stored amount %q is not a non-negative integer", s)
	}
	return v, nil
}

// Address is an issued deposit address.
type Address struct {
	UserID  uint32
	Address string
}

// IssueAddress records a user's address, or returns the one already
// recorded. A different address for the same user is an error: the seed
// never changes.
func (s *Store) IssueAddress(ctx context.Context, userID uint32, address string) (created bool, err error) {
	res, err := s.db.ExecContext(ctx, `INSERT OR IGNORE INTO addresses (user_id, address, created_at) VALUES (?, ?, ?)`, userID, address, s.now().Unix())
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	if n == 1 {
		return true, nil
	}
	var have string
	if err := s.db.QueryRowContext(ctx, `SELECT address FROM addresses WHERE user_id = ?`, userID).Scan(&have); err != nil {
		return false, err
	}
	if have != address {
		return false, fmt.Errorf("user %d already has %s, not %s", userID, have, address)
	}
	return false, nil
}

// AddressOf returns a user's issued address, or "" if none was issued.
func (s *Store) AddressOf(ctx context.Context, userID uint32) (string, error) {
	var a string
	err := s.db.QueryRowContext(ctx, `SELECT address FROM addresses WHERE user_id = ?`, userID).Scan(&a)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return a, err
}

// Addresses lists every issued address in user order.
func (s *Store) Addresses(ctx context.Context) ([]Address, error) {
	return s.addresses(ctx, `SELECT user_id, address FROM addresses ORDER BY user_id`)
}

// IssueTronAddress records a user's TRON address, or checks the one already
// recorded: a different one is an error, as for IssueAddress.
func (s *Store) IssueTronAddress(ctx context.Context, userID uint32, address string) (created bool, err error) {
	res, err := s.db.ExecContext(ctx, `INSERT OR IGNORE INTO tron_addresses (user_id, address) VALUES (?, ?)`, userID, address)
	if err != nil {
		return false, err
	}
	if n, _ := res.RowsAffected(); n == 1 {
		return true, nil
	}
	have, err := s.TronAddressOf(ctx, userID)
	if err != nil {
		return false, err
	}
	if have != address {
		return false, fmt.Errorf("user %d already has TRON address %s, not %s", userID, have, address)
	}
	return false, nil
}

// TronAddressOf returns a user's TRON address, or "" if none was issued.
func (s *Store) TronAddressOf(ctx context.Context, userID uint32) (string, error) {
	var a string
	err := s.db.QueryRowContext(ctx, `SELECT address FROM tron_addresses WHERE user_id = ?`, userID).Scan(&a)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return a, err
}

// TronAddresses lists every issued TRON address in user order.
func (s *Store) TronAddresses(ctx context.Context) ([]Address, error) {
	return s.addresses(ctx, `SELECT user_id, address FROM tron_addresses ORDER BY user_id`)
}

// UserOf returns the user an address was issued to.
func (s *Store) UserOf(ctx context.Context, address string) (uint32, bool, error) {
	var id uint32
	err := s.db.QueryRowContext(ctx, `SELECT user_id FROM addresses WHERE address = ?`, address).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, false, nil
	}
	return id, err == nil, err
}

// Unhooked lists addresses not yet added to a network's webhook.
func (s *Store) Unhooked(ctx context.Context, network string) ([]Address, error) {
	return s.addresses(ctx, `SELECT a.user_id, a.address FROM addresses a
		WHERE NOT EXISTS (SELECT 1 FROM hooked h WHERE h.network = ? AND h.user_id = a.user_id)
		ORDER BY a.user_id`, network)
}

func (s *Store) addresses(ctx context.Context, q string, args ...any) ([]Address, error) {
	rows, err := s.db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Address
	for rows.Next() {
		var a Address
		if err := rows.Scan(&a.UserID, &a.Address); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// MarkHooked records addresses as added to a network's webhook.
func (s *Store) MarkHooked(ctx context.Context, network string, users []uint32) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, u := range users {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO hooked (network, user_id) VALUES (?, ?)`, network, u); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// Webhook returns a network's Alchemy webhook, if one is recorded.
func (s *Store) Webhook(ctx context.Context, network string) (id, signingKey string, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT id, signing_key FROM webhooks WHERE network = ?`, network).Scan(&id, &signingKey)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", nil
	}
	return id, signingKey, err
}

// SetWebhook records a network's webhook. A new webhook starts with no
// addresses hooked.
func (s *Store) SetWebhook(ctx context.Context, network, id, signingKey string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `INSERT INTO webhooks (network, id, signing_key) VALUES (?, ?, ?)
		ON CONFLICT (network) DO UPDATE SET id = excluded.id, signing_key = excluded.signing_key`, network, id, signingKey); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM hooked WHERE network = ?`, network); err != nil {
		return err
	}
	return tx.Commit()
}

// Total is the cumulative amount an address has received of one token, as
// of a confirmed block.
type Total struct {
	Seq       int64
	UserID    uint32
	Address   string
	Network   string
	Token     string
	Received  *big.Int
	Balance   *big.Int
	Block     uint64
	BlockHash string
	Time      int64
}

// Outcome is what ApplyTotal did.
type Outcome int

const (
	// Unchanged: the received total is the same; the balance and block
	// were updated.
	Unchanged Outcome = iota
	// Raised: the received total grew and got a new feed sequence.
	Raised
	// Older: a newer block was already recorded; nothing changed.
	Older
	// Lowered: the received total would fall. Nothing changed; it needs a
	// person.
	Lowered
)

// ApplyTotal records a total read at a block. The received total never
// falls and never goes back to an older block.
func (s *Store) ApplyTotal(ctx context.Context, t Total) (Outcome, *big.Int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, nil, err
	}
	defer tx.Rollback()
	var have, block = "", uint64(0)
	err = tx.QueryRowContext(ctx, `SELECT received, block FROM totals WHERE user_id = ? AND network = ? AND token = ?`,
		t.UserID, t.Network, t.Token).Scan(&have, &block)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		if t.Received.Sign() == 0 {
			return Unchanged, new(big.Int), nil
		}
		seq, err := nextSeq(ctx, tx)
		if err != nil {
			return 0, nil, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO totals (user_id, network, token, received, balance, block, block_hash, time, seq)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, t.UserID, t.Network, t.Token, t.Received.String(), t.Balance.String(),
			t.Block, t.BlockHash, s.now().Unix(), seq); err != nil {
			return 0, nil, err
		}
		return Raised, new(big.Int), tx.Commit()
	case err != nil:
		return 0, nil, err
	}
	prev, err := bigOf(have)
	if err != nil {
		return 0, nil, err
	}
	if t.Block <= block {
		return Older, prev, nil
	}
	switch t.Received.Cmp(prev) {
	case -1:
		return Lowered, prev, nil
	case 0:
		_, err = tx.ExecContext(ctx, `UPDATE totals SET balance = ?, block = ?, block_hash = ? WHERE user_id = ? AND network = ? AND token = ?`,
			t.Balance.String(), t.Block, t.BlockHash, t.UserID, t.Network, t.Token)
		if err != nil {
			return 0, nil, err
		}
		return Unchanged, prev, tx.Commit()
	}
	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return 0, nil, err
	}
	_, err = tx.ExecContext(ctx, `UPDATE totals SET received = ?, balance = ?, block = ?, block_hash = ?, time = ?, seq = ?
		WHERE user_id = ? AND network = ? AND token = ?`, t.Received.String(), t.Balance.String(), t.Block, t.BlockHash,
		s.now().Unix(), seq, t.UserID, t.Network, t.Token)
	if err != nil {
		return 0, nil, err
	}
	return Raised, prev, tx.Commit()
}

const totalCols = `t.seq, t.user_id, a.address, t.network, t.token, t.received, t.balance, t.block, t.block_hash, t.time`

func scanTotal(sc interface{ Scan(...any) error }) (Total, error) {
	var t Total
	var rec, bal string
	if err := sc.Scan(&t.Seq, &t.UserID, &t.Address, &t.Network, &t.Token, &rec, &bal, &t.Block, &t.BlockHash, &t.Time); err != nil {
		return t, err
	}
	var err error
	if t.Received, err = bigOf(rec); err != nil {
		return t, err
	}
	t.Balance, err = bigOf(bal)
	return t, err
}

// TotalsOf lists a user's totals.
func (s *Store) TotalsOf(ctx context.Context, userID uint32) ([]Total, error) {
	return s.totals(ctx, `SELECT `+totalCols+` FROM totals t JOIN addresses a ON a.user_id = t.user_id
		WHERE t.user_id = ? ORDER BY t.network, t.token`, userID)
}

// Unswept lists a network's totals whose last read balance is not zero.
func (s *Store) Unswept(ctx context.Context, network string) ([]Total, error) {
	return s.totals(ctx, `SELECT `+totalCols+` FROM totals t JOIN addresses a ON a.user_id = t.user_id
		WHERE t.network = ? AND t.balance != '0' ORDER BY t.user_id, t.token`, network)
}

func (s *Store) totals(ctx context.Context, q string, args ...any) ([]Total, error) {
	return queryTotals(ctx, s.db, q, args...)
}

type querier interface {
	QueryContext(ctx context.Context, q string, args ...any) (*sql.Rows, error)
}

func queryTotals(ctx context.Context, db querier, q string, args ...any) ([]Total, error) {
	rows, err := db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Total
	for rows.Next() {
		t, err := scanTotal(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// Alert is a message for the operators.
type Alert struct {
	Seq   int64
	Level string
	Text  string
	Time  int64
}

// AddAlert queues an alert for the app to forward.
func (s *Store) AddAlert(ctx context.Context, level, text string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	seq, err := nextSeq(ctx, tx)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO alerts (seq, level, text, time) VALUES (?, ?, ?, ?)`, seq, level, text, s.now().Unix()); err != nil {
		return err
	}
	return tx.Commit()
}

// FeedItem is a total or an alert, in sequence order.
type FeedItem struct {
	Seq   int64
	Total *Total
	Alert *Alert
}

// Feed returns up to limit items after seq. A total appears once, at the
// sequence of its latest change. Totals and alerts are read in one
// transaction: a write between the two reads could otherwise give an alert a
// sequence past a total the first read missed, and the reader's cursor would
// skip that total.
func (s *Store) Feed(ctx context.Context, after int64, limit int) ([]FeedItem, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	totals, err := queryTotals(ctx, tx, `SELECT `+totalCols+` FROM totals t JOIN addresses a ON a.user_id = t.user_id
		WHERE t.seq > ? ORDER BY t.seq LIMIT ?`, after, limit)
	if err != nil {
		return nil, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT seq, level, text, time FROM alerts WHERE seq > ? ORDER BY seq LIMIT ?`, after, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var alerts []Alert
	for rows.Next() {
		var a Alert
		if err := rows.Scan(&a.Seq, &a.Level, &a.Text, &a.Time); err != nil {
			return nil, err
		}
		alerts = append(alerts, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]FeedItem, 0, len(totals)+len(alerts))
	i, j := 0, 0
	for len(out) < limit && (i < len(totals) || j < len(alerts)) {
		if j >= len(alerts) || (i < len(totals) && totals[i].Seq < alerts[j].Seq) {
			t := totals[i]
			out = append(out, FeedItem{Seq: t.Seq, Total: &t})
			i++
		} else {
			a := alerts[j]
			out = append(out, FeedItem{Seq: a.Seq, Alert: &a})
			j++
		}
	}
	return out, nil
}

// Sweep is a token transfer from a deposit address to the treasury.
type Sweep struct {
	ID      int64
	Network string
	UserID  uint32
	Token   string
	Amount  *big.Int
	Nonce   uint64
	TxHash  string
	Raw     string
	State   string
	Block   uint64
	Created int64
}

// RecordSweep writes a signed sweep before it is broadcast. A transaction
// already recorded, byte for byte the same, is the same sweep and is left
// as it is.
func (s *Store) RecordSweep(ctx context.Context, w Sweep) error {
	now := s.now().Unix()
	_, err := s.db.ExecContext(ctx, `INSERT INTO sweeps (network, user_id, token, amount, nonce, tx_hash, raw, state, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tx_hash) DO NOTHING`,
		w.Network, w.UserID, w.Token, w.Amount.String(), w.Nonce, w.TxHash, w.Raw, Sent, now, now)
	return err
}

// Sweeps lists a user's sweeps on a network, oldest first.
func (s *Store) Sweeps(ctx context.Context, network string, userID uint32) ([]Sweep, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, network, user_id, token, amount, nonce, tx_hash, raw, state, block, created_at
		FROM sweeps WHERE network = ? AND user_id = ? ORDER BY id`, network, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Sweep
	for rows.Next() {
		var w Sweep
		var amount string
		if err := rows.Scan(&w.ID, &w.Network, &w.UserID, &w.Token, &amount, &w.Nonce, &w.TxHash, &w.Raw, &w.State, &w.Block, &w.Created); err != nil {
			return nil, err
		}
		if w.Amount, err = bigOf(amount); err != nil {
			return nil, err
		}
		out = append(out, w)
	}
	return out, rows.Err()
}

// HasSweeps reports whether any sweep was ever signed for a user on a
// network.
func (s *Store) HasSweeps(ctx context.Context, network string, userID uint32) (bool, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM sweeps WHERE network = ? AND user_id = ?`, network, userID).Scan(&n)
	return n > 0, err
}

// SettleSweep records how a sent sweep ended. Only a sent sweep changes.
func (s *Store) SettleSweep(ctx context.Context, id int64, state string, block uint64) error {
	_, err := s.db.ExecContext(ctx, `UPDATE sweeps SET state = ?, block = ?, updated_at = ? WHERE id = ? AND state = ?`,
		state, block, s.now().Unix(), id, Sent)
	return err
}

// GasTopup is native coin sent from the gas wallet to a deposit address.
type GasTopup struct {
	ID      int64
	Network string
	UserID  uint32
	Value   *big.Int
	Nonce   uint64
	TxHash  string
	Raw     string
	State   string
	Created int64
}

// RecordGasTopup writes a signed gas top-up before it is broadcast.
func (s *Store) RecordGasTopup(ctx context.Context, g GasTopup) (int64, error) {
	now := s.now().Unix()
	res, err := s.db.ExecContext(ctx, `INSERT INTO gas_topups (network, user_id, value, nonce, tx_hash, raw, state, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, g.Network, g.UserID, g.Value.String(), g.Nonce, g.TxHash, g.Raw, Sent, now, now)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// OpenGasTopups lists a user's gas top-ups on a network that are still sent.
func (s *Store) OpenGasTopups(ctx context.Context, network string, userID uint32) ([]GasTopup, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, network, user_id, value, nonce, tx_hash, raw, state, created_at
		FROM gas_topups WHERE network = ? AND user_id = ? AND state = ? ORDER BY id`, network, userID, Sent)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []GasTopup
	for rows.Next() {
		var g GasTopup
		var v string
		if err := rows.Scan(&g.ID, &g.Network, &g.UserID, &v, &g.Nonce, &g.TxHash, &g.Raw, &g.State, &g.Created); err != nil {
			return nil, err
		}
		if g.Value, err = bigOf(v); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

// SettleGasTopup records how a sent gas top-up ended.
func (s *Store) SettleGasTopup(ctx context.Context, id int64, state string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE gas_topups SET state = ?, updated_at = ? WHERE id = ? AND state = ?`,
		state, s.now().Unix(), id, Sent)
	return err
}

// Transfer is an incoming token transfer as a webhook reported it. It is shown
// to the customer while it confirms and never credited: credit comes only from
// totals read at a confirmed block.
type Transfer struct {
	Network  string
	TxHash   string
	LogIndex uint64
	UserID   uint32
	Token    string
	Amount   *big.Int
	Block    uint64
	SeenAt   int64
	// Confirmed: the user's total of this token was last read at or past
	// the transfer's block, so the total includes it.
	Confirmed bool
}

// RecordTransfer keeps a reported transfer; a repeated delivery changes
// nothing.
func (s *Store) RecordTransfer(ctx context.Context, t Transfer) error {
	_, err := s.db.ExecContext(ctx, `INSERT OR IGNORE INTO transfers (network, tx_hash, log_index, user_id, token, amount, block, seen_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, t.Network, t.TxHash, t.LogIndex, t.UserID, t.Token, t.Amount.String(), t.Block, s.now().Unix())
	return err
}

// RemoveTransfer forgets a transfer whose log a reorganization removed.
func (s *Store) RemoveTransfer(ctx context.Context, network, txHash string, logIndex uint64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM transfers WHERE network = ? AND tx_hash = ? AND log_index = ?`, network, txHash, logIndex)
	return err
}

// TransfersOf lists up to limit of a user's transfers seen at or after since,
// newest first.
func (s *Store) TransfersOf(ctx context.Context, userID uint32, since time.Time, limit int) ([]Transfer, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT tr.network, tr.tx_hash, tr.log_index, tr.user_id, tr.token, tr.amount, tr.block, tr.seen_at,
		COALESCE(t.block, 0) >= tr.block
		FROM transfers tr LEFT JOIN totals t ON t.user_id = tr.user_id AND t.network = tr.network AND t.token = tr.token
		WHERE tr.user_id = ? AND tr.seen_at >= ? ORDER BY tr.seen_at DESC, tr.block DESC, tr.log_index DESC LIMIT ?`,
		userID, since.Unix(), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Transfer
	for rows.Next() {
		var t Transfer
		var amount string
		if err := rows.Scan(&t.Network, &t.TxHash, &t.LogIndex, &t.UserID, &t.Token, &amount, &t.Block, &t.SeenAt, &t.Confirmed); err != nil {
			return nil, err
		}
		if t.Amount, err = bigOf(amount); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}
