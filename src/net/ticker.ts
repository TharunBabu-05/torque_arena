// Browsers slow page timers to one tick per second in a hidden tab. A worker
// timer is exempt, so a match keeps running if the host looks away.
export function ticker(run: () => void, interval: number) {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),' + interval + ')'], { type: 'text/javascript' }))
    const worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = run
    let backup = 0
    worker.onerror = () => { worker.terminate(); backup ||= window.setInterval(run, interval) }
    return () => { worker.terminate(); window.clearInterval(backup) }
  } catch {
    const timer = window.setInterval(run, interval)
    return () => window.clearInterval(timer)
  }
}
