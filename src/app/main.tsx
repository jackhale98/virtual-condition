import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { keepOffline } from './offline'
import '../theme.css'
import '../drawing/drawing.css'
import './app.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
// Last, so that trouble with it can never keep the game itself off the screen.
keepOffline()
