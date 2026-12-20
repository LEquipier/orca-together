import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {readFile, mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const run = promisify(execFile)
let capturing = false

// Only invoked by the panel capture button. Never send the result over the network here.
export async function capture() {
  if (capturing) return {cancelled:true}
  capturing = true
  const opts = {timeout:90000, windowsHide:true, maxBuffer:800000, encoding:'utf8'}
  try {
    if (process.platform === 'win32') {
      const script = fileURLToPath(new URL('./select.ps1',import.meta.url))
      const {stdout} = await run(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
        ['-NoProfile','-NonInteractive','-STA','-File',script],opts)
      const data = stdout.trim()
      if (!data) return {cancelled:true}
      if (!data.startsWith('/9j/')) return {error:true}
      return {data}
    }
    const dir = await mkdtemp(join(tmpdir(),'orca-together-'))
    try {
      const path = join(dir,'area.jpg')
      if (process.platform === 'darwin') {
        await run('/usr/sbin/screencapture',['-i','-x','-t','jpg',path],opts)
        await run('/usr/bin/sips',['-Z','1440','-s','formatOptions','72',path],opts)
      } else {
        await run('gnome-screenshot',['-a','-f',path],opts)
      }
      const bytes = await readFile(path)
      if (bytes.length > 600000) return {error:true}
      return {data:bytes.toString('base64')}
    } finally {await rm(dir,{recursive:true,force:true})}
  } catch {return {error:true}}
  finally {capturing=false}
}
