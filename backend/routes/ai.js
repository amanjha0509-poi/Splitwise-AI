const express = require('express');
const multer = require('multer');
const { GoogleGenAI } = require('@google/genai');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// Store uploaded image in RAM (max 5 MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// POST /api/ai/scan-bill
router.post('/scan-bill', authMiddleware, upload.single('receipt'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a receipt image (field name: "receipt").' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is missing in .env.' });
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    const prompt = `Analyze this restaurant bill/receipt image and return ONLY valid JSON with this exact structure (no markdown, no code fences):
{
  "description": "Restaurant name or short bill description",
  "items": [
    {
      "name": "Item name",
      "price": 100.00,
      "qty": 1,
      "dietary": "veg" | "non-veg" | "other"
    }
  ],
  "taxAndTip": 0.00,
  "totalAmount": 0.00
}
Rules:
- "price" should be the total line price for that item (as a number).
- Classify each food item as "veg", "non-veg", or "other" (for drinks/desserts/unclear).
- Put GST/VAT/service charge/tip combined in "taxAndTip".
- Ensure all values are numbers, not strings with currency symbols.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          inlineData: {
            mimeType: req.file.mimetype,
            data: req.file.buffer.toString('base64'),
          },
        },
        prompt,
      ],
    });

    // Clean any accidental markdown fences and parse JSON
    const rawText = response.text.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsedBill = JSON.parse(rawText);

    res.json({ bill: parsedBill });
  } catch (err) {
    console.error('AI scan error:', err.message);
    res.status(500).json({ error: 'Failed to scan receipt. Make sure the image is clear and try again.' });
  }
});

module.exports = router;
