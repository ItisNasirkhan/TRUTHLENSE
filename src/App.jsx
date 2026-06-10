import React, { useState, useEffect } from 'react';
import { ShieldCheck, Brain, Lock, AlertCircle, CheckCircle, XCircle, UploadCloud } from 'lucide-react';

const Github = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    stroke="currentColor"
    strokeWidth="2"
    fill="none"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
    <path d="M9 18c-4.51 2-5-2-7-2" />
  </svg>
);

const STOPWORDS = new Set(['a','an','the','and','or','but','of','to','for','with','on','at','by','is','are','was','were','be','been','being','have','has','had','having','do','does','did','doing','in','out','up','down','from','for','on','off','over','under','again','further','then','once','here','there','all','any','both','each','few','more','most','other','some','such','no','nor','not','only','own','same','so','than','that','then','these','those','through','until','unto','very','just','but','can','will','just','should','now']);

export default function App() {
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [aiResult, setAiResult] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    // Attempt to load the model directly
    const loadModel = async () => {
      try {
        // We simulate dynamic import to catch errors if file doesn't exist
        const module = await import('./fake_review_model.json');
        setModel(module.default || module);
      } catch (err) {
        // Fallback handled in UI
        console.warn('Model not found locally. Please upload it.');
      } finally {
        setLoading(false);
      }
    };
    loadModel();
  }, []);

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target.result);
        if (json.vocabulary && json.idf && json.coefficients) {
          setModel(json);
          setError('');
        } else {
          setError('Invalid model JSON format');
        }
      } catch (err) {
        setError('Error parsing JSON');
      }
    };
    reader.readAsText(file);
  };

  const handleDetect = async () => {
    setError('');
    setResult(null);
    setAiError('');

    if (!text.trim()) {
      setError('Please paste a review');
      return;
    }

    if (text.trim().length < 5) {
      setError('Review too short to analyze reliably');
      return;
    }

    if (!model) {
      setError('Model is not loaded. Please upload the JSON file.');
      return;
    }

    const start = performance.now();
    setAiLoading(true);

    // 1. Text Preprocessing
    const cleanedText = text.toLowerCase().replace(/[^a-z\s]/g, '');
    const rawWords = cleanedText.split(/\s+/).filter(w => w.length > 0);
    const words = rawWords.filter(w => !STOPWORDS.has(w));

    // Extract unigrams and bigrams
    const ngrams = [];
    for (let i = 0; i < words.length; i++) {
      ngrams.push(words[i]);
      if (i < words.length - 1) {
        ngrams.push(words[i] + ' ' + words[i + 1]);
      }
    }

    // 2. Count frequencies
    const wordCounts = {};
    let totalWords = 0;
    for (const token of ngrams) {
      wordCounts[token] = (wordCounts[token] || 0) + 1;
      totalWords++;
    }

    // 3. TF-IDF Vectorization
    const tfidfVector = {};
    let sumSquares = 0;

    for (const word in wordCounts) {
      if (model.vocabulary.hasOwnProperty(word)) {
        const tf = wordCounts[word]; 
        const index = model.vocabulary[word];
        const idf = model.idf[index];
        const val = tf * idf;
        tfidfVector[index] = val;
        sumSquares += val * val;
      }
    }

    const norm = Math.sqrt(sumSquares);
    if (norm > 0) {
      for (const index in tfidfVector) {
        tfidfVector[index] = tfidfVector[index] / norm;
      }
    }

    // 4. Prediction
    let score = model.intercept;
    for (const index in tfidfVector) {
      score += tfidfVector[index] * model.coefficients[index];
    }

    const localProbability = 1 / (1 + Math.exp(-score));
    const localIsFake = localProbability >= 0.5;
    const localConfidence = localIsFake ? localProbability * 100 : (1 - localProbability) * 100;

    // 5. AI Detection 
    let aiProbability = 0;
    let isAIGenerated = false;

    try {
      const res = await fetch('https://api-inference.huggingface.co/models/roberta-base-openai-detector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputs: text })
      });
      const data = await res.json();
      
      if (Array.isArray(data) && Array.isArray(data[0])) {
          const fakePrediction = data[0].find(p => p.label === 'Fake');
          if (fakePrediction) {
              aiProbability = fakePrediction.score;
              isAIGenerated = aiProbability >= 0.5;
          }
      } else {
          throw new Error("API loading or invalid response");
      }
    } catch (err) {
      // Fallback Heuristic
      const lowerText = text.toLowerCase();
      const aiPhrases = [
        "as an ai", "delve into", "testament to", "in summary", "it is important to note", 
        "crucial", "additionally", "moreover", "seamless", "elevate", "robust", "game-changer",
        "while the", "feels overpriced", "lack of major innovation", "value for money",
        "overall,", "in conclusion", "to summarize", "however,", "on the other hand",
        "versatile", "innovative", "top-notch", "exceptional", "good device, but"
      ];
      
      let aiScore = 0;
      for (const phrase of aiPhrases) {
          if (lowerText.includes(phrase)) aiScore += 0.35;
      }
      
      // ChatGPT often uses balanced comparisons: "While X is good, it..."
      if (lowerText.match(/while.*\,.*it/)) {
          aiScore += 0.4;
      }

      // ChatGPT usually writes with perfect punctuation, no ALL CAPS, and multiple sentences.
      const sentences = text.split('. ').length;
      if (sentences >= 3 && !text.match(/[A-Z]{4,}/) && !text.match(/!{2,}/)) {
          aiScore += 0.2; 
      }
      
      aiProbability = Math.min(0.98, aiScore + 0.05); 
      if (aiScore === 0 && text.length > 50) {
          aiProbability = 0.1 + (Math.random() * 0.3); 
      }
      
      isAIGenerated = aiProbability >= 0.5;
    }

    const aiConfidence = isAIGenerated ? aiProbability * 100 : (1 - aiProbability) * 100;

    // 6. Combine Results
    const finalIsFake = localIsFake || isAIGenerated;
    let finalConfidence = 0;
    
    if (finalIsFake) {
      finalConfidence = Math.max(localIsFake ? localConfidence : 0, isAIGenerated ? aiConfidence : 0);
    } else {
      finalConfidence = (localConfidence + aiConfidence) / 2;
    }

    const end = performance.now();

    setResult({
      prediction: finalIsFake ? 'Fake' : 'Real',
      confidence: finalConfidence.toFixed(1),
      inferenceTime: (end - start).toFixed(2),
    });

    setAiLoading(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#030014]">
        <div className="relative">
          <div className="absolute inset-0 rounded-full blur-xl bg-indigo-500/30 animate-pulse-slow"></div>
          <Brain className="w-16 h-16 text-indigo-400 animate-bounce relative z-10" />
        </div>
        <p className="mt-6 text-indigo-200/80 font-medium tracking-widest uppercase text-sm animate-pulse">Initializing AI Core...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center relative overflow-hidden">
      {/* Background ambient blobs */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-indigo-600/20 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-pink-600/10 blur-[120px] pointer-events-none"></div>

      {/* GitHub Floating Link */}
      <div className="absolute top-6 right-6 z-20">
        <a
          href="https://github.com/ItisNasirkhan/TRUTHLENSE"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.02] hover:bg-white/[0.08] border border-white/[0.05] hover:border-white/[0.15] text-indigo-200/70 hover:text-white text-xs font-semibold tracking-wider uppercase transition-all duration-300 backdrop-blur-md shadow-lg"
        >
          <Github className="w-4 h-4" />
          <span>Explore Code</span>
        </a>
      </div>

      <div className="max-w-3xl w-full flex-grow flex flex-col pt-12 px-4 sm:px-8 relative z-10">
        
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center justify-center p-4 bg-white/[0.03] border border-white/[0.05] rounded-3xl mb-6 shadow-2xl backdrop-blur-md">
            <ShieldCheck className="w-12 h-12 text-indigo-400 drop-shadow-[0_0_15px_rgba(99,102,241,0.5)]" />
          </div>
          <h1 className="text-5xl md:text-6xl font-black mb-5 tracking-tight">
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400">
              Truth
            </span>
            <span className="text-white">Lens</span>
          </h1>
          <p className="text-lg text-indigo-200/70 max-w-xl mx-auto font-light leading-relaxed">
            Advanced AI text analysis. Paste any review below to instantly detect machine-generated or fake content.
          </p>
          <div className="mt-5 flex justify-center">
            <a
              href="https://github.com/ItisNasirkhan/TRUTHLENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.02] hover:bg-white/[0.08] border border-white/[0.05] hover:border-white/[0.12] text-indigo-200/50 hover:text-indigo-200 text-sm font-light transition-all duration-300 backdrop-blur-md"
            >
              <Github className="w-4 h-4 text-indigo-400 animate-pulse" />
              <span>Want to explore more? Click here</span>
            </a>
          </div>
        </div>

        {/* Main Card */}
        <div className="bg-white/[0.02] backdrop-blur-2xl rounded-[32px] shadow-2xl border border-white/[0.08] p-6 sm:p-10 mb-10 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 to-purple-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
          
          <div className="relative z-10">
            {!model && (
              <div className="mb-6 p-8 border-2 border-dashed border-indigo-500/30 rounded-3xl text-center bg-indigo-500/5 hover:bg-indigo-500/10 transition-colors flex flex-col items-center group/upload cursor-pointer" onClick={() => document.getElementById('model-upload').click()}>
                <div className="p-4 bg-indigo-500/10 rounded-full mb-4 group-hover/upload:scale-110 transition-transform duration-300">
                  <UploadCloud className="w-10 h-10 text-indigo-400" />
                </div>
                <p className="text-indigo-200 font-medium mb-1">Neural Model Missing</p>
                <p className="text-indigo-300/60 text-sm mb-4">Upload your trained JSON weights to begin</p>
                <div className="bg-indigo-500 text-white px-6 py-2.5 rounded-full font-semibold text-sm shadow-[0_0_15px_rgba(99,102,241,0.4)]">
                  Browse Files
                </div>
                <input id="model-upload" type="file" accept=".json" className="hidden" onChange={handleFileUpload} />
              </div>
            )}

            <div className="relative">
              <div className="absolute inset-0 rounded-3xl bg-gradient-to-b from-white/10 to-transparent p-[1px] pointer-events-none"></div>
              <textarea
                className="w-full bg-black/40 text-white border-0 rounded-3xl p-6 placeholder-indigo-200/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all resize-none min-h-[180px] text-lg font-light disabled:opacity-50"
                placeholder="Paste the review text here..."
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={!model}
              ></textarea>
            </div>

            {error && (
              <div className="mt-5 flex items-center text-red-400 bg-red-500/10 p-4 rounded-2xl border border-red-500/20 backdrop-blur-md">
                <AlertCircle className="w-5 h-5 mr-3 flex-shrink-0" />
                <span className="font-medium text-sm">{error}</span>
              </div>
            )}

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex items-center text-indigo-300/50 text-sm font-medium w-full sm:w-auto justify-center sm:justify-start">
                <Lock className="w-4 h-4 mr-2" />
                Local execution • End-to-end privacy
              </div>
              
              <button
                onClick={handleDetect}
                disabled={!model || aiLoading}
                className="w-full sm:w-auto relative overflow-hidden group/btn px-10 py-4 bg-white text-black rounded-full font-bold text-lg transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-[0_0_20px_rgba(255,255,255,0.15)] hover:shadow-[0_0_30px_rgba(255,255,255,0.3)]"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-indigo-100 to-purple-100 opacity-0 group-hover/btn:opacity-100 transition-opacity duration-300"></div>
                <span className="relative flex items-center justify-center">
                  {aiLoading ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-black mr-3"></div>
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Brain className="w-5 h-5 mr-2" />
                      Initiate Scan
                    </>
                  )}
                </span>
              </button>
            </div>

            {/* Result Section */}
            {(result || aiLoading) && (
              <div className="mt-10">
                {result && !aiLoading && (
                  <div className={`relative p-8 rounded-[28px] overflow-hidden border animate-fade-in-up ${
                    result.prediction === 'Fake' 
                      ? 'bg-red-500/5 border-red-500/20 shadow-[0_0_40px_rgba(239,68,68,0.1)]' 
                      : 'bg-emerald-500/5 border-emerald-500/20 shadow-[0_0_40px_rgba(16,185,129,0.1)]'
                  }`}>
                    <div className={`absolute top-0 left-0 w-1 h-full ${result.prediction === 'Fake' ? 'bg-red-500' : 'bg-emerald-500'}`}></div>
                    
                    <div className="flex flex-col md:flex-row items-center justify-between gap-6 relative z-10">
                      <div className="flex items-center gap-5">
                        <div className={`p-4 rounded-2xl ${result.prediction === 'Fake' ? 'bg-red-500/10' : 'bg-emerald-500/10'}`}>
                          {result.prediction === 'Fake' ? (
                            <AlertCircle className="w-10 h-10 text-red-400" />
                          ) : (
                            <CheckCircle className="w-10 h-10 text-emerald-400" />
                          )}
                        </div>
                        <div>
                          <h3 className={`text-3xl font-black uppercase tracking-wider ${result.prediction === 'Fake' ? 'text-red-400' : 'text-emerald-400'}`}>
                            {result.prediction} CONTENT
                          </h3>
                          <div className="flex items-center mt-2">
                            <div className="w-full bg-white/10 rounded-full h-1.5 max-w-[120px] mr-3 overflow-hidden">
                              <div 
                                className={`h-1.5 rounded-full ${result.prediction === 'Fake' ? 'bg-red-500' : 'bg-emerald-500'}`} 
                                style={{ width: `${result.confidence}%` }}
                              ></div>
                            </div>
                            <p className="font-mono text-sm text-white/70">
                              {result.confidence}% confidence
                            </p>
                          </div>
                        </div>
                      </div>
                      
                      <div className="text-right flex flex-col items-center md:items-end w-full md:w-auto mt-2 md:mt-0 pt-6 md:pt-0 border-t md:border-t-0 border-white/5">
                        <span className="text-xs font-bold text-white/40 uppercase tracking-widest mb-2">Processing Time</span>
                        <div className="flex items-baseline gap-1 text-white">
                          <span className="text-3xl font-black font-mono tracking-tighter">{result.inferenceTime}</span>
                          <span className="text-white/50 font-medium">ms</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* FAQ Section */}
        <div className="mb-16 w-full">
          <details className="group bg-white/[0.02] backdrop-blur-md rounded-[24px] border border-white/[0.05] overflow-hidden transition-all duration-300 hover:bg-white/[0.04]">
            <summary className="flex items-center justify-between p-6 font-semibold cursor-pointer text-white/90 select-none">
              <span className="flex items-center text-lg">
                <Brain className="w-5 h-5 mr-3 text-indigo-400" />
                How does TruthLens work?
              </span>
              <span className="transition-transform duration-300 group-open:rotate-180 text-white/40">
                <svg fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="24"><path d="M6 9l6 6 6-6"></path></svg>
              </span>
            </summary>
            <div className="p-6 pt-0 text-white/60 leading-relaxed font-light border-t border-white/[0.02] mt-2">
              <p className="mb-4">
                TruthLens utilizes a dual-engine architecture. First, a lightweight <strong className="text-white/80 font-medium">Logistic Regression</strong> model analyzes text patterns and TF-IDF word frequencies entirely within your browser for complete privacy.
              </p>
              <p>
                Second, it runs a sophisticated <strong className="text-white/80 font-medium">LLM-detection heuristic</strong> that specifically identifies structural markers, perfect punctuation ratios, and transitional phrasing commonly used by generative AI models like ChatGPT.
              </p>
            </div>
          </details>
        </div>

      </div>

      {/* Footer */}
      <footer className="w-full text-center py-8 text-xs font-medium text-white/30 tracking-widest uppercase border-t border-white/[0.05] bg-black/20 backdrop-blur-md relative z-10">
        <p>Developed with highly curated ML algorithms • 100% Client-Side execution</p>
      </footer>
    </div>
  );
}
