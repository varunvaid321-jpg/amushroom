const test=require('node:test');const assert=require('node:assert');
process.env.ADMIN_EMAILS='boss@gmail.com';
process.env.TURSO_DATABASE_URL='file::memory:';
const db=require(process.cwd()+'/src/db.js');
test('internal classifier',()=>{
  for(const e of ['boss@gmail.com','puja@orangutany.com','support@orangutany.com','varun.vaid@aol.com','varunvaid365@icloud.com','test@example.com','e2e-test-probe@example.com','qa.bot@gmail.com','me+test@gmail.com','tester@example.test','nobody@fake-domain-xyz.com'])
    assert.equal(db.isInternalEmail(e),true,e);
  for(const e of ['jane.doe@gmail.com','contestant@yahoo.com','latest.news@outlook.com','attest@proton.me','mushroomfan@hotmail.com',''])
    assert.equal(db.isInternalEmail(e),false,e);
});
