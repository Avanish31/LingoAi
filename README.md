# AI Language Partner

A premium AI-powered chatbot designed to help you improve your English through constant conversation and real-time correction.

## Features
- **Smart Correction**: AI identifies mistakes and explains them.
- **Contextual Conversation**: Remembers last 10-20 messages.
- **Personalized Learning**: Tracks your common mistake types.
- **Daily Practice**: Get a daily task to improve your skills.
- **Glassmorphism UI**: Modern and sleek and very effecient  design.

## Local Setup

1. **Clone the repo** (or copy files).
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Environment setup**:
   - Create a `.env` file in the root.
   - Add your `GEMINI_API_KEY` (get one from [Google AI Studio](https://aistudio.google.com/)).
   - Add `MONGODB_URI` (default is local).
4. **Run the server**:
   ```bash
   node server.js
   ```
5. Open `http://localhost:3000`.

## Railway Deployment

1. **Connect your GitHub repo** to Railway.
2. **Add Variables**:
   - Go to the **Variables** tab in your Railway project.
   - Add `GEMINI_API_KEY`.
   - Add `MONGODB_URI` (You can provision a MongoDB service on Railway and copy the connection string).
3. **Public Port**: Railway will automatically detect the `PORT` variable.
4. **Deploy**: Railway will use `npm start` (make sure it's in `package.json`).

*Note: The `package.json` has been updated with a start script.*
