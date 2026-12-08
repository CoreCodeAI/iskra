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
import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'

// Iskra API modification: "/" is the marketing site (web/, routed by Caddy). Any in-app
// navigation to "/" (logo, "back home" buttons, post-logout) becomes a full page load so
// the visitor lands on the real homepage instead of New API's built-in one.
function SiteHome() {
  useEffect(() => {
    window.location.replace('/')
  }, [])
  return null
}

export const Route = createFileRoute('/')({
  component: SiteHome,
})
