const mongoose = require('mongoose');

const guestbookSchema = new mongoose.Schema({
  houseOwnerId: { type: String, required: true },
  authorId: { type: String, required: true },
  authorName: String,
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Guestbook', guestbookSchema);
