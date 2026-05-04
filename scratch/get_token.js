const path = require('path');
const { generateToken } = require(path.join(__dirname, '../src/middleware/auth'));
require('dotenv').config();

const userId = '69f3ab66a1a9f2d515353c23'; 
const token = generateToken(userId);
console.log(token);
process.exit();
