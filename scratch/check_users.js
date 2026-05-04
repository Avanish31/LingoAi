const mongoose = require('mongoose');
const User = require('../src/models/User');
require('dotenv').config();

async function check() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-language-partner');
  const count = await User.countDocuments();
  console.log(`User count: ${count}`);
  const users = await User.find({}, 'email');
  console.log('Users:', users);
  process.exit();
}
check();
