'use strict';
// Zero-dependency secret-free backup CLI for VEXO SUB.
// Usage: node backup.cjs [destination_dir]
// Excludes API keys (.env) and customer order delivery codes; prints SHA-256 digest.
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const {openStore}=require('./db.cjs');

function runBackup(outDir){
  const stateFile=process.env.TAKILA_PREVIEW_FILE||path.join(__dirname,'takila-preview.json');
  const targetDir=path.resolve(outDir||path.join(__dirname,'backups'));
  fs.mkdirSync(targetDir,{recursive:true});
  const store=openStore(stateFile);
  const snapshot=store.exportBackup();
  const payload=JSON.stringify(snapshot,null,2);
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const filePath=path.join(targetDir,'vexo-sub-backup-'+stamp+'.json');
  fs.writeFileSync(filePath,payload,{encoding:'utf8',mode:0o600});
  const sha256=createHash('sha256').update(payload).digest('hex');
  return {filePath,sha256,bytes:Buffer.byteLength(payload,'utf8'),schema:snapshot.schema};
}

if(require.main===module){
  const res=runBackup(process.argv[2]);
  console.log('BACKUP_OK:',res.filePath,'BYTES:',res.bytes,'SCHEMA:',res.schema,'SHA256:',res.sha256);
}
module.exports={runBackup};
