// Standalone Chrome regression for both rendering paths. All requests are
// answered from the local source folder, with no signaling or wallet access.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')

for (const webgl of [false, true]) {
  const browser = await chromium.launch({
    headless: true, channel:'chrome', args:[webgl ? '--enable-unsafe-swiftshader' : '--disable-webgl']
  })
  try {
    const page = await browser.newPage({viewport:{width:940,height:655}})
    const errors = []
    page.on('pageerror',e => errors.push(String(e)))
    await page.route('**/*',async route => {
      const file = new URL(route.request().url()).pathname.slice(1)
      if (!file) return route.fulfill({
        contentType: 'text/html', body:'<!doctype html><style>body{margin:0;background:#130e29}#board,#board>canvas{width:100vw;height:100vh}</style><link rel="stylesheet" href="fonts.css"><div id="board"></div>'
      })
      if (!/^[a-z-]+\.(?:css|js)$/.test(file)) return route.abort()
      return route.fulfill({
        contentType: file.endsWith('css') ? 'text/css' : 'text/javascript',
        body: await readFile(new URL('../src/'+file,import.meta.url))
      })
    })
    await page.goto('http://localhost/')
    const init = await page.evaluate(async () => {
      await Promise.all(['Space','Body','Display'].map(f=>document.fonts.load('700 20px '+f)))
      const {createBoard} = await import('./board.js')
      const {createGame,applyAction,BOARD} = await import('./engine.js')
      const host = document.querySelector('#board')
      const game = createGame()
      const picks = []
      const board = createBoard(host,id => picks.push(id))
      board.refresh(game)
      const surface = host.querySelector('canvas')
      Object.assign(window,{board,game,picks,applyAction,surface,host})
      return [board.avatars.length,surface.dataset.faces,!!surface.getContext('webgl2'),
        BOARD.length,BOARD.filter(t => t.kind === 'property').length]
    })
    assert.deepEqual(init,[7,'5,3',webgl,40,27])
    // Sample the projected 3 x 3 pip grid directly from the canvas pixels.
    // An incorrect face texture must fail even if its data-faces value is right.
    const failures = await page.evaluate(webgl => {
      const copy = document.createElement('canvas')
      copy.width = surface.width
      copy.height = surface.height
      const ctx = copy.getContext('2d',{willReadFrequently:true})
      const width = parseFloat(host.style.getPropertyValue('--field'))
      const height = parseFloat(host.style.getPropertyValue('--field-h'))
      const scale = surface.width/innerWidth
      const theta = Math.PI*.216
      const cameraY = 27*Math.cos(theta), cameraZ = 27*Math.sin(theta)
      const a = Math.atan2(cameraZ-.24,cameraY)
      const depth = (y,z) => (cameraY-y)*Math.cos(a)+(cameraZ-z)*Math.sin(a)
      function sample(sign,i,j) {
        if (webgl) {
          const rot = sign===1 ? -.33 : .32
          const x = sign*.66+.205*(i*Math.cos(rot)+j*Math.sin(rot))
          const y = .896
          const z = .33+sign*.067+.205*(j*Math.cos(rot)-i*Math.sin(rot))
          const unit = width/12.34*depth(.064,0)/depth(y,z)
          return [x*unit, ((z-.24)*Math.cos(a)-y*Math.sin(a))*unit]
        }
        const dx = width/9, dy = height/9, size = dx*.58
        const x = .246*i, y = .246*j, az = .29*sign
        return [
          dx*.48*sign+size*(x*Math.cos(az)-y*Math.sin(az)),
          dy*(.13-.063+.053*sign)+size*(Math.cos(.47)*(y*Math.cos(az)+x*Math.sin(az))-.5*Math.sin(.47))
        ]
      }
      const mismatches = []
      for (let first=1; first<=6; first++) for (let second=1; second<=6; second++) {
        board.refresh({...game,dice:[first,second]})
        ctx.drawImage(surface,0,0)
        const counts = [-1,1].map(sign => {
          let dots=0
          for (const i of [-1,0,1]) for (const j of [-1,0,1]) {
            const [x,y] = sample(sign,i,j)
            const data = ctx.getImageData(Math.round((innerWidth/2+x)*scale),Math.round((innerHeight/2+y)*scale),1,1).data
            if (data[0]<100) dots++
          }
          return dots
        })
        if (first !== counts[0] || second !== counts[1] || counts.join(',') !== surface.dataset.faces)
          mismatches.push([first,second,...counts])
      }
      board.refresh(game)
      return mismatches
    },webgl)
    assert.deepEqual(failures,[])
    // Project the expected center of each space independently of the board
    // raycaster. The CSS field size represents the fitted view before zoom.
    const projectCenters = ({ webgl, yaw = 0, zoom = 1, pan = 0, tilt = Math.PI*.216 }) => {
      const width = parseFloat(host.style.getPropertyValue('--field'))
      const height = parseFloat(host.style.getPropertyValue('--field-h'))
      const cameraY = 27*Math.cos(tilt), cameraZ = 27*Math.sin(tilt)
      const a = Math.atan2(cameraZ-.24,cameraY)
      const depth = (y,z) => (cameraY-y)*Math.cos(a)+(cameraZ-z)*Math.sin(a)
      const project = (x,y,z) => {
        const unit = width/12.34*depth(.064,0)/depth(y,z)
        return [innerWidth/2+x*unit,innerHeight/2+((z-.24)*Math.cos(a)-y*Math.sin(a))*unit]
      }
      if (webgl) {
        const halfZ = 10.22/2
        const span = project(0,.064,halfZ)[1]-project(0,.064,-halfZ)[1]
        if (Math.abs(span-height)>1) throw Error('Unexpected playfield height')
      }
      return Array.from({length:40}, (_,id) => {
        const edge = Math.floor(id/10), n = id%10
        const col = [0,n,10,10-n][edge]-5
        const row = [10-n,0,n,10][edge]-5
        if (!webgl) return [innerWidth/2+col*width/9,innerHeight/2+(row-.063)*height/9]
        const x = col*1.38, y = .22, z = row*1.14
        const u = x*Math.cos(yaw) - z*Math.sin(yaw) + pan*12.34/(width*zoom)
        const v = x*Math.sin(yaw) + z*Math.cos(yaw)
        const [px,py] = project(u,y,v)
        return [innerWidth/2+(px-innerWidth/2)*zoom,innerHeight/2+(py-innerHeight/2)*zoom]
      })
    }
    // Exercise every corner, all 27 networks, exchanges and mining pools.
    const centers = await page.evaluate(projectCenters,{webgl})
    for (const [x,y] of centers) await page.mouse.click(x,y)
    assert.deepEqual(await page.evaluate(()=>picks),Array.from({length:40},(_,i)=>i))
    if (webgl) {
      const waitForPaint = () => page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      const checkPicks = async (pose, ids) => {
        await waitForPaint()
        const projected = await page.evaluate(projectCenters,{webgl,...pose})
        for (const id of ids) {
          const [x,y] = projected[id]
          assert.ok(x>0 && x<940 && y>0 && y<655, 'Expected a visible test space ' + id)
          await page.mouse.click(x,y)
        }
        // A gesture must not have added a spurious pick on pointer release.
        assert.deepEqual(await page.evaluate(() => picks.splice(0)), ids)
      }
      const drag = async (dx,dy) => {
        await page.mouse.move(470,327)
        await page.mouse.down()
        await page.mouse.move(470+dx,327+dy,{steps:4})
        await page.mouse.up()
      }
      await page.evaluate(() => { picks.length=0 })
      await drag(-100,24)
      await page.waitForSelector('#board.free-camera')
      const pose = { yaw:.7, tilt:Math.PI*.216-.12 }
      await checkPicks(pose,[5,15,25,35])
      // Zoom around the center, then shift-drag horizontally. Check the same
      // space IDs after each movement, at their new screen positions.
      await page.mouse.move(470,327.5)
      await page.evaluate(() => {
        window.wheelSeen = false
        surface.addEventListener('wheel', () => { window.wheelSeen=true }, {once:true})
      })
      await page.mouse.wheel(0,-155)
      await page.waitForFunction(() => window.wheelSeen)
      pose.zoom = Math.exp(155*.0016)
      await checkPicks(pose,[5,15,25,35])
      await page.keyboard.down('Shift')
      await drag(64,0)
      await page.keyboard.up('Shift')
      await checkPicks({...pose,pan:64},[5,15,25,35])
      await page.evaluate(() => board.reset())
      assert.equal(await page.locator('#board.free-camera').count(),0)
      assert.deepEqual(await page.evaluate(projectCenters,{webgl}),centers)
      await checkPicks({},[2,11,26,39])
      console.log('WebGL picks passed after orbit, tilt, zoom, pan and reset.')
    }
    const trip = await page.evaluate(async () => {
      const state = structuredClone(game)
      const landing = applyAction(state,{type:'roll',dice:[1,3]})
      if (!landing.card?.rocket) throw Error('The launch fixture must reach The Moon')
      const snapshot=JSON.stringify([state,landing])
      const stages=[]
      const watch=new MutationObserver(()=>stages.push(surface.dataset.launch||'landed'))
      watch.observe(surface,{attributes:true,attributeFilter:['data-launch']})
      board.refresh(state,[4,3,2])
      await board.roll(state,landing,.5)
      watch.disconnect()
      if (snapshot!==JSON.stringify([state,landing]))throw Error('The animation changed signed state')
      board.refresh(landing,[4,3,2])
      const faces=surface.dataset.faces
      board.refresh(game)
      return {stages,faces}
    })
    assert.deepEqual(trip,{stages:['moon','landed'],faces:'1,3'})
    const rolled = await page.evaluate(async () => {
      let s=game
      const outcomes=[]
      for (let i=1; i<=6; i++) {
        const next=applyAction(s,{type:'roll',dice:[i,7-i]})
        await board.roll(s,next,i===1?.4:0)
        outcomes.push(surface.dataset.faces)
        board.refresh(next)
        const landed = next.phase === 'buy' ? applyAction(next,{type:'buy'}) : next
        s=applyAction(landed,{type:'end'})
        board.refresh(s)
      }
      return outcomes
    })
    assert.deepEqual(rolled,['1,6','2,5','3,4','4,3','5,2','6,1'])
    await page.evaluate(()=>board.view())
    await page.setViewportSize({width:390,height:300})
    const layout = await page.evaluate(() => {
      board.resize()
      const css = name => parseFloat(host.style.getPropertyValue(name))
      return css('--field')<390 && css('--field-h')<300 && css('--action-top')<100
    })
    assert.ok(layout)
    assert.deepEqual(errors,[])
    console.log(webgl?'WebGL':'Canvas', 'passed all 36 rendered dice pairs, animated landing, all 40 picks and resize.')
  } finally {
    await browser.close()
  }
}
