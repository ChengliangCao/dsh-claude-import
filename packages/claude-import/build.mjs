import {build} from 'esbuild'
import {copyFile} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=fileURLToPath(new URL('.',import.meta.url))
export const buildClient=(write=true)=>build({write,absWorkingDir:root,entryPoints:['src/client/index.ts'],outfile:'dist/client.js',bundle:true,platform:'browser',
  format:'cjs',target:'es2022',external:['react','react/jsx-runtime'],jsx:'automatic',loader:{'.css':'text'},
  banner:{js:"window.__ModuleLoader__.load({id:'@local/dsh-claude-import', factory:require=>{const module={exports:{}};const exports=module.exports;"},
  footer:{js:'return module.exports}});'}})

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  await build({absWorkingDir:root,entryPoints:['src/index.ts'],outfile:'dist/index.js',bundle:true,platform:'node',format:'esm',target:'node24'})
  await buildClient()
  await copyFile(new URL('../../LICENSE',import.meta.url),new URL('./LICENSE',import.meta.url))
}
