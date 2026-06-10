import express from 'express';
import cors from 'cors';
import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const HUGGING_FACE_TOKEN = process.env.HF_TOKEN || ''; 

app.post('/api/detect-ai', async (req, res) => {
    try {
        const { text } = req.body;
        
        if (!text) {
            return res.status(400).json({ error: 'Text is required' });
        }

        const headers = {};
        if (HUGGING_FACE_TOKEN) {
            headers['Authorization'] = `Bearer ${HUGGING_FACE_TOKEN}`;
        }

        // We use Roberta Base OpenAI Detector from HuggingFace
        const response = await axios.post(
            'https://api-inference.huggingface.co/models/roberta-base-openai-detector',
            { inputs: text },
            { headers }
        );

        // response.data usually looks like: [[{label: "Fake", score: 0.99}, {label: "Real", score: 0.01}]]
        // 'Fake' in this model means AI-generated. 'Real' means human-written.
        
        let aiProbability = 0;
        let isAIGenerated = false;

        if (Array.isArray(response.data) && Array.isArray(response.data[0])) {
            const predictions = response.data[0];
            const fakePrediction = predictions.find(p => p.label === 'Fake');
            if (fakePrediction) {
                aiProbability = fakePrediction.score;
                isAIGenerated = aiProbability >= 0.5;
            }
        } else {
            console.log("Unexpected HF response:", response.data);
            if (response.data.error && response.data.error.includes("is currently loading")) {
               return res.status(503).json({ error: 'AI model is warming up, please try again in 20 seconds.' });
            }
        }

        res.json({
            isAIGenerated,
            confidence: (aiProbability * 100).toFixed(1)
        });

    } catch (error) {
        console.error('Error calling Hugging Face API:', error.message);
        if (error.response && error.response.data) {
             console.error('HF API Error details:', error.response.data);
             if (error.response.data.error && error.response.data.error.includes("is currently loading")) {
                 return res.status(503).json({ error: 'AI model is warming up, please try again in 20 seconds.' });
             }
        }
        // If external API fails (like DNS or rate limits), fallback to a basic heuristic for demonstration
        console.log("Falling back to local heuristic due to API failure...");
        const fallbackText = req.body.text || "";
        const lowerText = fallbackText.toLowerCase();
        const aiPhrases = ["as an ai", "delve into", "testament to", "in summary", "it is important to note", "crucial", "additionally,", "moreover,", "seamless", "elevate", "robust", "game-changer"];
        let aiScore = 0;
        for (const phrase of aiPhrases) {
            if (lowerText.includes(phrase)) aiScore += 0.2;
        }
        
        let aiProbability = Math.min(0.95, aiScore + 0.1); // Base score 0.1
        // Make it slightly random for demonstration if no phrases found
        if (aiScore === 0 && fallbackText.length > 50) {
            aiProbability = 0.1 + (Math.random() * 0.3); // 10% to 40%
        } else if (aiScore > 0) {
            aiProbability = Math.min(0.99, aiScore + 0.5); // Boost if phrases found
        }
        
        res.json({
            isAIGenerated: aiProbability >= 0.5,
            confidence: (aiProbability * 100).toFixed(1),
            fallback: true
        });
    }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
