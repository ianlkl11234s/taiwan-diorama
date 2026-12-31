import { launchCloud } from './cloud.mjs';
import assert from 'node:assert/strict';

const browser = await launchCloud();
try {
  for (const standalone of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      new URL(
        standalone ? 'SOMEWHERE-pictures.html' : 'index.html',
        process.env.GALLERY || 'http://127.0.0.1:4394/',
      ).href,
      { timeout: 90000 },
    );
    const stats = await page.evaluate(async (standalone) => {
      const decode = async (selector) =>
        Promise.all([...document.querySelectorAll(selector)].map((img) => img.decode()));
      await decode('main img');
      const pairs = new Set(),
        time = [];
      for (let p = 0; p < 6; p++) {
        document.querySelectorAll('#places button')[p].click();
        const video = document.getElementById('film');
        if (!standalone) {
          await video.play();
          time.push(video.duration);
          video.pause();
        }
        for (let i = 0; i < 3; i++) {
          const select = document.getElementById('distance');
          select.selectedIndex = i;
          select.dispatchEvent(new Event('change'));
          for (let t = 0; t < 6; t++) {
            document.querySelectorAll('#times button')[t].click();
            await decode('#compare img');
            const [a, b] = Array.from(document.querySelectorAll('#compare img'), (e) => e.src);
            if (standalone) {
              const name = book.places[p].id + '-' + i + '-' + t + '.jpg';
              if (images['baseline/' + name] !== a || images['final/' + name] !== b)
                throw Error('embedded image mismatch');
            } else if (a.replace('/baseline/', '/final/') !== b) throw Error('image mismatch');
            pairs.add(a);
          }
        }
      }
      const reel = document.querySelectorAll('video')[1];
      if (!standalone) {
        await reel.play();
        time.push(reel.duration);
        reel.pause();
      }
      return { pairs: pairs.size, time, standalone };
    }, standalone);
    assert.equal(stats.pairs, 108);
    assert.deepEqual(stats.time, standalone ? [] : [8, 8, 8, 8, 48, 8, 48]);
    await page.locator('#compare img').last().click();
    assert.ok(await page.locator('#zoom').isVisible());
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(stats));
    await page.close();
  }
} finally {
  await browser.close();
}
