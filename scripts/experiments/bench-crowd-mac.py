"""macOS 實機量測。需要 Chrome、Playwright 和事先建好的靜態網站。
python3 scripts/experiments/bench-crowd-mac.py dist /private/tmp/crowd-new
"""

from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
import time, json, subprocess, argparse, re, threading

parser = argparse.ArgumentParser()
parser.add_argument("build", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--intervals", type=int, default=10, help="常駐測量的 30 秒區間數")
parser.add_argument("--gpu", action="store_true", help="加測水岸與同步繪圖，記錄操作及一分鐘常駐 GPU")
opts = parser.parse_args()
if opts.intervals < 0:
    parser.error("--intervals 不可小於零")
root = opts.build.resolve()
out = opts.output.resolve()
out.mkdir(exist_ok=True, parents=True)
label = "mac"
if not (root / "web/viewer.html").is_file():
    parser.error("請先執行 npm run build")


def gpu_samples(samples, stop):
    # 整機 GPU 佔用，不限於測試視窗。與原測試的 98 至 222 秒區間對齊。
    if not opts.gpu:
        time.sleep(98)
    while not stop.is_set():
        raw = subprocess.check_output(
            ["ioreg", "-r", "-c", "AGXAccelerator", "-d", "1"], text=True
        )
        m = re.search('"Device Utilization %"=([0-9]+)', raw)
        if m:
            samples.append([time.monotonic(), int(m.group(1))])
        (out / "mac-gpu.json").write_text(json.dumps(samples))
        if not opts.gpu and len(samples) >= 120:
            return
        stop.wait(.95 if opts.gpu else 1)


def log(*s):
    print(*s, flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(
        channel="chrome",
        headless=False,
        args=[
            "--use-angle=metal",
            "--enable-precise-memory-info",
            "--window-size=1200,880",
        ],
    )
    c = b.new_browser_cdp_session()
    t = b.new_page(
        viewport={"width": 1100, "height": 760},
        device_scale_factor=2,
        reduced_motion="no-preference",
    )
    t.set_default_timeout(120000)

    def local(r):
        u = urlparse(r.request.url)
        path = (root / u.path.lstrip("/")).resolve()
        if u.hostname == "localhost" and path.is_relative_to(root) and path.is_file():
            r.fulfill(path=str(path))
        else:
            r.abort()

    t.route("**/*", local)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.on(
        "console",
        lambda e: (
            log(e.text[:400])
            if e.type == "error" and "ERR_FAILED" not in e.text
            else None
        ),
    )
    t.goto(
        "http://localhost:4391/web/viewer.html?scene=nye&crowd=1",
        wait_until="domcontentloaded",
    )
    t.wait_for_function("window.__diorama?.ready || window.__diorama?.failed")
    assert t.evaluate("!!window.__diorama.ready && !!window.__crowd"), errors
    info = t.evaluate(
        """()=>{const r=__diorama._dbg().renderer,gl=r.getContext();return {gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),size:[gl.drawingBufferWidth,gl.drawingBufferHeight],moving:__crowd.layer.moving,cars:__crowd.cars,visible:document.visibilityState}}"""
    )
    log(b.version, info)
    assert "SwiftShader" not in info["gpu"] and "Apple" in info["gpu"]
    assert info["size"] == [2200, 1520] and info["visible"] == "visible", info
    t.evaluate(
        "__crowd.play(false);__crowd.fireworks?.(false);__crowd.shot('district');__crowd.show('ember',65000);__crowd.setRate(4);document.querySelector('#crowdLab').hidden=true"
    )
    t.wait_for_timeout(3500)
    data = dict(version=b.version, info=info, runs=[])

    def save():
        (out / (label + ".json")).write_text(json.dumps(data, indent=2))

    def measure():
        procs = c.send("SystemInfo.getProcessInfo")["processInfo"]
        cpu = sum(x["cpuTime"] for x in procs)
        rss = subprocess.run(
            ["ps", "-o", "rss=", "-p", ",".join(str(x["id"]) for x in procs)],
            capture_output=True,
            text=True,
        )
        res = t.evaluate(
            """()=>{const {renderer:r}=__diorama._dbg();return {frames:__diorama.frames(),cache:{...__crowd.cacheStats},jsMB:performance.memory.usedJSHeapSize/1048576,mem:{...r.info.memory},dpr:r.getPixelRatio(),visible:!document.hidden,error:r.getContext().getError()}}"""
        )
        return dict(
            res,
            at=time.monotonic(),
            cpu=cpu,
            rssMB=sum(int(n) for n in rss.stdout.split()) / 1024,
        )

    def run(kind, secs):
        start = measure()
        perf = t.evaluate(
            """([kind,secs])=>new Promise(resolve=>{let start,prev=__diorama.frames(),last,samples=[],dpr=2,hidden=0;function tick(now){
    start??=now;const k=Math.min(1,(now-start)/1000/secs);
    if(document.hidden)hidden++;
    const n=__diorama.frames();if(n!==prev){if(last)samples.push(now-last);last=now;prev=n}
    dpr=Math.min(dpr,__diorama._dbg().renderer.getPixelRatio());
    if(kind==='rotate')__diorama.setCamera(305+90*k,59,.82,[-.693,.028,-.699]);
    if(kind==='zoom')__diorama.setCamera(305,59,.82*Math.pow(3,-Math.sin(2*Math.PI*k)),[-.693,.028,-.699]);
    if(k<1)requestAnimationFrame(tick);else{samples.sort((a,b)=>a-b);resolve({p95:samples[Math.floor(.95*samples.length)],minDpr:dpr,hidden})}}
    requestAnimationFrame(tick)})""",
            [kind, secs],
        )
        end = measure()
        dt = end["at"] - start["at"]
        row = dict(
            kind=kind,
            seconds=dt,
            fps=(end["frames"] - start["frames"]) / dt,
            cpuPct=(end["cpu"] - start["cpu"]) / dt * 100,
            start=start,
            end=end,
            **perf
        )
        data["runs"].append(row)
        save()
        log(
            kind,
            round(dt, 2),
            round(row["fps"], 2),
            round(row["cpuPct"], 2),
            round(end["rssMB"]),
            perf,
        )

    for shot in ["district", "plaza", "overview"]:
        t.evaluate("s=>__crowd.shot(s)", shot)
        t.wait_for_timeout(1000)
        t.screenshot(path=str(out / (label + "-" + shot + ".png")))
    samples, stop = [], threading.Event()
    if opts.gpu:
        for name, dist, target in [
            ("bank", .205, [-.768, .011, -.715]),
            ("pond", .18, [-.742, .011, -.847]),
        ]:
            t.evaluate("([d,x])=>__diorama.setCamera(350,68,d,x)", [dist,target])
            t.wait_for_timeout(520)
            t.screenshot(path=str(out / f"{label}-{name}.png"))
        t.evaluate("__crowd.shot('district')")
        t.wait_for_timeout(1000)
        # 每組末端讀回一個像素，包含等待 GPU 的時間。
        data['draw']=t.evaluate("""()=>{
  const {renderer:r}=__diorama._dbg(),gl=r.getContext(),pixel=new Uint8Array(4);
  const samples={};
  const flush=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
  for(const name of ['fixed','plaza','overview']){
   const runs=[];
   for(let round=0;round<6;round++){
    __crowd.shot(name==='fixed'?'district':name);__diorama.renderSync();flush();
    const start=performance.now();
    for(let j=0;j<32;j++){
     __crowd.layer.tick(j/24);__diorama.renderSync()
    }
    flush();runs.push((performance.now()-start)/32);
   }
   samples[name]=runs
  }
  return samples
 }""")
        threading.Thread(target=gpu_samples, args=(samples, stop), daemon=True).start()
    t.evaluate("__crowd.play(true);__crowd.shot('district')")
    t.wait_for_timeout(2500)
    for _ in range(2):
        for kind in ["rotate", "zoom"]:
            t.evaluate("__crowd.shot('district')")
            t.wait_for_timeout(1000 if opts.gpu else 1300)
            run(kind, 10)
    t.evaluate("__crowd.shot('district')")
    t.wait_for_timeout(2500)
    if opts.gpu:
        t.wait_for_timeout(1500)
    elif opts.intervals >= 8:
        threading.Thread(target=gpu_samples, args=(samples, stop), daemon=True).start()
    for _ in range(4 if opts.gpu else opts.intervals):
        run("soak", 15 if opts.gpu else 30)
    t.evaluate("__crowd.play(false)")
    t.wait_for_timeout(1500)
    run("paused", 4 if opts.gpu else 5)
    stop.set()
    if opts.gpu:
        data["samples"] = samples.copy()
        save()
    assert not errors, errors
    assert not any(
        r["hidden"] or r["start"]["error"] or r["end"]["error"] for r in data["runs"]
    ), "分頁曾被隱藏或 WebGL 發生錯誤"
    assert data["runs"][-1]["fps"] == 0, "暫停後仍在重繪"
    log("done")
