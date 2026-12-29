const inputs = new Map([
  ['CAM_01', ['Арена · статичная камера 01', '#35d5ff']],
  ['CAM_02', ['Арена · статичная камера 02 по диагонали', '#9d8aff']],
  ['HMD_01', ['Вид из шлема · пилот 01', '#35d5ff']],
  ['HMD_02', ['Вид из шлема · пилот 02', '#ff5477']],
  ['UE_AR', ['Unreal Engine · летающая AR-камера', '#75f0b5']],
])

const source = new URLSearchParams(location.search).get('input')
const entry = inputs.get(source)
if (entry) {
  const [description, color] = entry
  document.querySelector('#source').textContent = source
  document.querySelector('#description').textContent = description
  document.querySelector('#mapping').textContent = 'IN_' + source + ' → ' + source + ' → Свойства → URL'
  document.documentElement.style.setProperty('--accent', color)
}
