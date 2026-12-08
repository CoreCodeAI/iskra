/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { IskraAttribution } from '@/components/iskra/attribution'
import { IskraLogo } from '@/components/iskra/iskra-logo'

type AuthLayoutProps = {
  children: React.ReactNode
}

// Iskra API modification: branded auth shell (logo → site home, glow card, attribution).
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className='relative flex min-h-svh flex-col overflow-hidden'>
      <div
        aria-hidden='true'
        className='pointer-events-none absolute top-[-20%] left-1/2 h-[620px] w-[1100px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgb(255_122_26/0.18),transparent)]'
      />
      <header className='relative z-10 px-5 pt-5 sm:px-8 sm:pt-7'>
        <a href='/' className='inline-flex transition-opacity hover:opacity-85'>
          <IskraLogo />
        </a>
      </header>
      <main className='relative z-10 flex flex-1 items-center justify-center px-4 py-10'>
        <div className='border-border w-full rounded-[28px] border bg-[linear-gradient(180deg,rgb(255_255_255/0.04),rgb(255_255_255/0.012))] p-6 shadow-[0_60px_160px_-40px_rgb(0_0_0/0.9)] backdrop-blur sm:w-[480px] sm:p-9'>
          <div className='flex flex-col space-y-2'>{children}</div>
        </div>
      </main>
      <footer className='relative z-10 px-5 pb-6 text-center sm:px-8'>
        <IskraAttribution />
      </footer>
    </div>
  )
}
