import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const binary=process.env.DSH_NODE_EXECUTABLE??'/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
const result=spawnSync(binary,[fileURLToPath(new URL('../packages/claude-import/tests/native.cjs',import.meta.url))],
  {stdio:'inherit',timeout:60000,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}})
if(result.error)console.error(result.error.code??'runtime-unavailable')
process.exitCode=result.status??1
