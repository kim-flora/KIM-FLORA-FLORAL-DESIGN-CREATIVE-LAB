// Bundles only the Lucide icons the Studio references, instead of the full icon set.
import {createRequire} from 'node:module';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
const lucide=createRequire(import.meta.url)('lucide/dist/umd/lucide.js');
const pascal=name=>name.replace(/(^|-)([a-z0-9])/g,(_,__,c)=>c.toUpperCase());
export function buildIcons(sources){
  const used={};
  for(const source of sources)for(const [,word] of source.matchAll(/['"`=]([A-Za-z][A-Za-z0-9-]{1,40})['"`]/g)){
    const name=/[A-Z]/.test(word[0])?word:pascal(word);
    if(Array.isArray(lucide.icons[name]))used[name]=lucide.icons[name];
  }
  const runtime=`(()=>{const icons=${JSON.stringify(used)};
const NS='http://www.w3.org/2000/svg';
function createElement([tag,attrs,children=[]]){const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));for(const child of children)el.append(createElement(child));return el;}
const pascal=n=>n.replace(/(^|-)([a-z0-9])/g,(_,__,c)=>c.toUpperCase());
function createIcons(options={}){const set=options.icons||icons;
  for(const node of document.querySelectorAll('[data-lucide]')){
    if(node instanceof SVGElement)continue;
    const name=node.getAttribute('data-lucide'),icon=set[pascal(name)];if(!icon)continue;
    const [tag,base,children]=icon,attrs={...base,'data-lucide':name};
    for(const a of node.attributes)attrs[a.name]=a.value;
    attrs.class=['lucide','lucide-'+name,node.getAttribute('class')].filter(Boolean).join(' ');
    node.replaceWith(createElement([tag,attrs,children]));
  }}
window.lucide={icons,createElement,createIcons};})();`;
  return {runtime,count:Object.keys(used).length};
}
