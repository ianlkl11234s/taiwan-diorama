// Render the selected edition at its neutral opening state. Use a local site.
import { launchCloud } from '../cloud.mjs'
import fs from 'node:fs'
const origin = new URL(process.env.ECHO_URL || 'http://127.0.0.1:4375/art/echo/')
const city = process.argv[2] || 'tainan'
if (!['keelung','tainan'].includes(city)) throw Error('Choose a published edition')
origin.search = '?place=' + city
const browser = await launchCloud()
try {
  const page = await browser.newPage()
  await page.goto(origin.href)
  const canvas = page.locator('canvas')
  await canvas.waitFor()
  const jpeg = await canvas.evaluate(el => el.toDataURL('image/jpeg', .97))
  fs.mkdirSync('work/echo', {recursive:true})
  fs.writeFileSync('work/echo/' + city + '-evening.jpg', Buffer.from(jpeg.split(',')[1], 'base64'))
} finally {
  await browser.close()
}
