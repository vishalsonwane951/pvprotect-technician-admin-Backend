import dotenv from 'dotenv';

dotenv.config();

console.log('\n🔍 Checking AWS environment variables...\n');

const vars = {
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
  AWS_REGION: process.env.AWS_REGION,
  DYNAMODB_TABLE_NAME: process.env.DYNAMODB_TABLE_NAME,
};

let allGood = true;

for (const [key, val] of Object.entries(vars)) {
  if (!val || val.trim() === '') {
    console.log(`❌ ${key} — MISSING or EMPTY`);
    allGood = false;
  } else {
    const masked = key.includes('SECRET') || key.includes('KEY')
      ? val.slice(0, 4) + '****' + val.slice(-4)
      : val;
    console.log(`✅ ${key} = ${masked}`);
  }
}

console.log(allGood ? '\n✅ All variables loaded OK.\n' : '\n❌ Fix the missing variables above in your .env file.\n');