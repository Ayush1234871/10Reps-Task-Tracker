import {readFileSync,writeFileSync} from 'node:fs';
const sourcePath=process.argv[2],sourceUrl=process.argv[3]||null;
if(!sourcePath)throw Error('Usage: node scripts/prepare-task-import.mjs <task-sheet.txt> [source-url]');
const source=readFileSync(sourcePath,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
const sections=source.split(/(?=^Task [—-] )/m).map(s=>s.trim()).filter(s=>/^Task [—-] /m.test(s));
if(!sections.length)throw Error('No tasks found. Start each task with a line: Task — Title');
const tasks=sections.map((text,i)=>({id:'drive-task-import-'+(i+1),sourceLabel:'Imported task '+(i+1),number:String(i+1).padStart(2,'0'),member:null,groupLabel:null,status:'Open',title:text.split('\n')[0].replace(/^Task [—-] /,''),description:text,priority:'Medium',timeline:'',sourceUrl,outcomeUrls:[]}));
writeFileSync('data/imported-tasks.json',JSON.stringify({sourceDocument:sourceUrl||'custom-task-sheet',tasks},null,2)+'\n');
console.log('Prepared '+tasks.length+' unassigned tasks. Review data/imported-tasks.json before importing.');
