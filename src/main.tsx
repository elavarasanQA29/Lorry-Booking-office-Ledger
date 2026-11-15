import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Tamil type is bundled with the app, so it still renders when the office has no internet
import '@fontsource-variable/anek-tamil/wght.css'
import './index.css'
import App from './App.tsx'
import { LoginScreen } from './components/LoginScreen'
import { loginRequired, useAccount } from './lib/auth'

// With a cloud backup the app opens only for a signed-in account; it then stays signed
// in on this phone, offline too, until Sign out in Settings
function Root() {
  const account = useAccount()
  if (loginRequired && !account) return <LoginScreen />
  return <App account={account} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
