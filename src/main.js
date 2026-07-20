import './style.css'
import { systems } from './data/systems.js'

for (const system of Object.values(systems)) {
  const count = document.getElementById(`${system.id}-component-count`)
  if (count && system.parts.length > 0) {
    count.textContent = `${String(system.parts.length).padStart(2, '0')} components`
  }
}
