import { useState, useEffect } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import { motion, AnimatePresence } from 'motion/react';
import { Loader2, Sparkles, AlertCircle, CheckCircle2, Video, Image as ImageIcon, ChevronRight, Play, Upload } from 'lucide-react';

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

type Step = 'API_KEY' | 'SETUP_INFLUENCER' | 'SELECT_INFLUENCER' | 'SELECT_PRODUCT' | 'SETUP_VIDEO' | 'VIDEO_RESULT';

export default function App() {
  const [step, setStep] = useState<Step>('API_KEY');
  const [error, setError] = useState<string | null>(null);

  // Influencer Setup
  const [creationMode, setCreationMode] = useState<'generate' | 'upload'>('generate');
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [charDesc, setCharDesc] = useState('');
  const [charStyle, setCharStyle] = useState('Anime');
  const [productGenre, setProductGenre] = useState('Fashion');

  // Candidates
  const [candidates, setCandidates] = useState<string[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<string | null>(null);
  const [isGeneratingCandidates, setIsGeneratingCandidates] = useState(false);

  // Products
  const [products, setProducts] = useState<any[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [isGeneratingProducts, setIsGeneratingProducts] = useState(false);

  // Video
  const [videoDesc, setVideoDesc] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isVideoGenerating, setIsVideoGenerating] = useState(false);
  const [videoProgress, setVideoProgress] = useState('');

  useEffect(() => {
    const checkApiKey = async () => {
      if (window.aistudio?.hasSelectedApiKey) {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        if (hasKey) {
          setStep('SETUP_INFLUENCER');
        }
      } else {
        // Fallback if not running in AI Studio environment with key selection
        setStep('SETUP_INFLUENCER');
      }
    };
    checkApiKey();
  }, []);

  const handleSelectApiKey = async () => {
    if (window.aistudio?.openSelectKey) {
      await window.aistudio.openSelectKey();
      setStep('SETUP_INFLUENCER');
    }
  };

  const getApiKey = () => {
    // @ts-ignore
    return process.env.API_KEY || process.env.GEMINI_API_KEY;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        setUploadedImage(result);
        setSelectedCandidate(result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerateCandidates = async () => {
    if (!charDesc) {
      setError("Please enter a character description.");
      return;
    }
    setIsGeneratingCandidates(true);
    setError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: getApiKey() });
      const basePrompt = `A portrait of an influencer. Style: ${charStyle}. Description: ${charDesc}. High quality, detailed, masterpiece, vertical portrait.`;
      const prompts = [
        `${basePrompt} Variation 1, looking directly at camera.`,
        `${basePrompt} Variation 2, slight smile, dynamic lighting.`,
        `${basePrompt} Variation 3, casual pose, natural lighting.`,
        `${basePrompt} Variation 4, confident expression, studio lighting.`
      ];
      
      const promises = prompts.map(async (p) => {
        const response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-image-preview',
          contents: p,
          config: {
            imageConfig: {
              aspectRatio: "3:4",
              imageSize: "1K"
            }
          }
        });
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData) {
            return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
          }
        }
        throw new Error("Image generation failed");
      });
      
      const results = await Promise.all(promises);
      setCandidates(results);
      setStep('SELECT_INFLUENCER');
    } catch (err: any) {
      setError(err.message || "Failed to generate candidates");
    } finally {
      setIsGeneratingCandidates(false);
    }
  };

  const handleGenerateProducts = async (overrideCandidate?: string | React.MouseEvent) => {
    const candidate = typeof overrideCandidate === 'string' ? overrideCandidate : selectedCandidate;
    if (!candidate) {
      setError("Please select an influencer.");
      return;
    }
    setIsGeneratingProducts(true);
    setError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: getApiKey() });
      
      const textResponse = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Generate 3 fictional products for an AI influencer to promote in the genre of "${productGenre}". Return a JSON array of objects with 'name', 'description', and 'imagePrompt'.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                imagePrompt: { type: Type.STRING }
              },
              required: ["name", "description", "imagePrompt"]
            }
          }
        }
      });
      
      const productsData = JSON.parse(textResponse.text || "[]");
      
      const productsWithImages = await Promise.all(productsData.map(async (p: any) => {
        const response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-image-preview',
          contents: `Product photography of ${p.name}. ${p.imagePrompt}. High quality, commercial lighting, clean background.`,
          config: {
            imageConfig: {
              aspectRatio: "1:1",
              imageSize: "1K"
            }
          }
        });
        let imgData = "";
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData) {
            imgData = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
            break;
          }
        }
        return { ...p, image: imgData };
      }));
      
      setProducts(productsWithImages);
      setStep('SELECT_PRODUCT');
    } catch (err: any) {
      setError(err.message || "Failed to generate products");
    } finally {
      setIsGeneratingProducts(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!videoDesc) {
      setError("Please describe the video.");
      return;
    }
    setIsVideoGenerating(true);
    setVideoProgress('Initializing video generation...');
    setError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: getApiKey() });
      
      const base64Data = selectedCandidate!.split(',')[1];
      const mimeType = selectedCandidate!.split(';')[0].split(':')[1];

      setVideoProgress('Sending request to Veo...');
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: `A TikTok style video of this influencer. ${videoDesc}. They are promoting a product: ${selectedProduct.name} - ${selectedProduct.description}. High quality, engaging, viral style.`,
        image: {
          imageBytes: base64Data,
          mimeType: mimeType,
        },
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '9:16'
        }
      });

      setVideoProgress('Generating video (this may take a few minutes)...');
      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({operation: operation});
        setVideoProgress('Still generating... please wait.');
      }

      if (operation.error) {
        throw new Error(`Video generation failed: ${operation.error.message || JSON.stringify(operation.error)}`);
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (!downloadLink) {
        console.error("Operation response:", operation.response);
        throw new Error("Video generation failed: No URI returned. Please try a different prompt or image.");
      }
      
      setVideoProgress('Fetching video file...');
      const response = await fetch(downloadLink, {
        method: 'GET',
        headers: {
          'x-goog-api-key': getApiKey() || '',
        },
      });
      
      if (!response.ok) {
        throw new Error(`Failed to fetch video: ${response.statusText}`);
      }
      
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      
      setVideoUrl(url);
      setStep('VIDEO_RESULT');
    } catch (err: any) {
      setError(err.message || "Failed to generate video");
    } finally {
      setIsVideoGenerating(false);
      setVideoProgress('');
    }
  };

  return (
    <div className="min-h-screen bg-bg text-slate-100 font-sans selection:bg-primary/30">
      <header className="border-b border-slate-800 bg-surface/50 backdrop-blur-md sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-primary" />
          <span className="font-bold text-lg tracking-tight">AI Influencer Studio</span>
        </div>
      </header>
      
      <main className="max-w-4xl mx-auto p-6 py-12">
        {error && (
          <div className="mb-8 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-3 text-red-400">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        <AnimatePresence mode="wait">
          {step === 'API_KEY' && (
            <motion.div
              key="apikey"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="flex flex-col items-center justify-center py-20"
            >
              <div className="max-w-md w-full bg-surface rounded-2xl p-8 shadow-2xl border border-slate-700 text-center">
                <Sparkles className="w-12 h-12 text-primary mx-auto mb-6" />
                <h1 className="text-2xl font-bold mb-4">Welcome to AI Influencer Studio</h1>
                <p className="text-slate-400 mb-8">
                  To generate high-quality images and videos, you need to select your Gemini API key.
                </p>
                <button
                  onClick={handleSelectApiKey}
                  className="w-full bg-primary hover:bg-primary-hover text-white font-semibold py-3 px-6 rounded-xl transition-colors"
                >
                  Select API Key
                </button>
              </div>
            </motion.div>
          )}

          {step === 'SETUP_INFLUENCER' && (
            <motion.div
              key="setup"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div>
                <h1 className="text-3xl font-bold mb-2">1. Choose Your Influencer</h1>
                <p className="text-slate-400">Generate a new AI character or upload an existing photo.</p>
              </div>

              <div className="flex gap-4 bg-surface p-1 rounded-xl border border-slate-800">
                <button
                  onClick={() => setCreationMode('generate')}
                  className={`flex-1 py-2.5 rounded-lg font-medium transition-colors ${creationMode === 'generate' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  Generate AI
                </button>
                <button
                  onClick={() => setCreationMode('upload')}
                  className={`flex-1 py-2.5 rounded-lg font-medium transition-colors ${creationMode === 'upload' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  Upload Photo
                </button>
              </div>

              <div className="bg-surface border border-slate-800 rounded-2xl p-6">
                <label className="block text-sm font-medium text-slate-300 mb-2">Target Product Genre</label>
                <select
                  value={productGenre}
                  onChange={(e) => setProductGenre(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="Fashion">Fashion & Apparel</option>
                  <option value="Cosmetics">Cosmetics & Beauty</option>
                  <option value="Gadgets">Gadgets & Tech</option>
                  <option value="Food">Food & Beverage</option>
                  <option value="Lifestyle">Lifestyle & Home</option>
                </select>
              </div>

              {creationMode === 'generate' ? (
                <div className="space-y-6">
                  <div className="bg-surface border border-slate-800 rounded-2xl p-6 space-y-6">
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">Character Description</label>
                      <textarea
                        value={charDesc}
                        onChange={(e) => setCharDesc(e.target.value)}
                        placeholder="e.g. A 20-year-old Japanese girl with pink hair, wearing streetwear..."
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl p-4 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent min-h-[120px]"
                      />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-2">Style</label>
                      <select
                        value={charStyle}
                        onChange={(e) => setCharStyle(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        <option value="Anime">Anime</option>
                        <option value="Realistic">Realistic / Live-action</option>
                        <option value="3D CG">3D CG</option>
                        <option value="Cinematic">Cinematic</option>
                      </select>
                    </div>
                  </div>

                  <button
                    onClick={handleGenerateCandidates}
                    disabled={isGeneratingCandidates || !charDesc}
                    className="w-full bg-primary hover:bg-primary-hover disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold py-4 px-6 rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    {isGeneratingCandidates ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Generating Candidates...
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-5 h-5" />
                        Generate Candidates
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-surface border border-slate-800 rounded-2xl p-6 space-y-6">
                    <label className="block text-sm font-medium text-slate-300 mb-2">Upload Photo</label>
                    <div className="flex items-center justify-center w-full">
                      <label className="flex flex-col items-center justify-center w-full h-64 border-2 border-slate-700 border-dashed rounded-xl cursor-pointer bg-slate-900 hover:bg-slate-800 transition-colors">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                          <Upload className="w-10 h-10 text-slate-400 mb-3" />
                          <p className="mb-2 text-sm text-slate-400"><span className="font-semibold">Click to upload</span> or drag and drop</p>
                          <p className="text-xs text-slate-500">PNG, JPG up to 5MB</p>
                        </div>
                        <input type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />
                      </label>
                    </div>
                    {uploadedImage && (
                      <div className="mt-4 flex flex-col items-center">
                        <p className="text-sm text-slate-400 mb-2">Selected Photo:</p>
                        <img src={uploadedImage} alt="Uploaded" className="h-48 w-auto object-cover rounded-xl border-2 border-primary" />
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => handleGenerateProducts(uploadedImage || undefined)}
                    disabled={!uploadedImage || isGeneratingProducts}
                    className="w-full bg-primary hover:bg-primary-hover disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold py-4 px-6 rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    {isGeneratingProducts ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Preparing Products...
                      </>
                    ) : (
                      <>
                        Confirm & Next
                        <ChevronRight className="w-5 h-5" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {step === 'SELECT_INFLUENCER' && (
            <motion.div
              key="select-infl"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div>
                <h1 className="text-3xl font-bold mb-2">2. Select Your Influencer</h1>
                <p className="text-slate-400">Choose the best variation to use for your videos.</p>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {candidates.map((img, idx) => (
                  <div
                    key={idx}
                    onClick={() => setSelectedCandidate(img)}
                    className={`relative cursor-pointer rounded-xl overflow-hidden border-2 transition-all ${
                      selectedCandidate === img ? 'border-primary ring-4 ring-primary/20' : 'border-transparent hover:border-slate-600'
                    }`}
                  >
                    <img src={img} alt={`Candidate ${idx + 1}`} className="w-full aspect-[3/4] object-cover" />
                    {selectedCandidate === img && (
                      <div className="absolute top-2 right-2 bg-primary text-white rounded-full p-1 shadow-lg">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <button
                onClick={handleGenerateProducts}
                disabled={!selectedCandidate || isGeneratingProducts}
                className="w-full bg-primary hover:bg-primary-hover disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold py-4 px-6 rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                {isGeneratingProducts ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Preparing Products...
                  </>
                ) : (
                  <>
                    Confirm & Next
                    <ChevronRight className="w-5 h-5" />
                  </>
                )}
              </button>
            </motion.div>
          )}

          {step === 'SELECT_PRODUCT' && (
            <motion.div
              key="select-prod"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div>
                <h1 className="text-3xl font-bold mb-2">3. Select a Product</h1>
                <p className="text-slate-400">Choose an AI-generated product for the influencer to promote.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {products.map((p, idx) => (
                  <div
                    key={idx}
                    onClick={() => setSelectedProduct(p)}
                    className={`cursor-pointer rounded-2xl overflow-hidden border-2 bg-surface transition-all flex flex-col ${
                      selectedProduct === p ? 'border-primary ring-4 ring-primary/20' : 'border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <img src={p.image} alt={p.name} className="w-full aspect-square object-cover" />
                    <div className="p-4 flex-1 flex flex-col">
                      <h3 className="font-bold text-lg mb-1">{p.name}</h3>
                      <p className="text-sm text-slate-400 line-clamp-3">{p.description}</p>
                    </div>
                  </div>
                ))}
              </div>

              <button
                onClick={() => setStep('SETUP_VIDEO')}
                disabled={!selectedProduct}
                className="w-full bg-primary hover:bg-primary-hover disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold py-4 px-6 rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                Create Video for this Product
                <ChevronRight className="w-5 h-5" />
              </button>
            </motion.div>
          )}

          {step === 'SETUP_VIDEO' && (
            <motion.div
              key="setup-vid"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div>
                <h1 className="text-3xl font-bold mb-2">4. Setup Video</h1>
                <p className="text-slate-400">Describe what the influencer should do in the TikTok video.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="col-span-1 space-y-4">
                  <div className="bg-surface border border-slate-800 rounded-2xl p-4 flex gap-4 items-center">
                    <img src={selectedCandidate!} alt="Influencer" className="w-16 h-16 rounded-lg object-cover" />
                    <div>
                      <p className="text-xs text-slate-400 uppercase font-bold tracking-wider">Influencer</p>
                      <p className="font-medium">Selected Character</p>
                    </div>
                  </div>
                  <div className="bg-surface border border-slate-800 rounded-2xl p-4 flex gap-4 items-center">
                    <img src={selectedProduct?.image} alt="Product" className="w-16 h-16 rounded-lg object-cover" />
                    <div>
                      <p className="text-xs text-slate-400 uppercase font-bold tracking-wider">Product</p>
                      <p className="font-medium line-clamp-1">{selectedProduct?.name}</p>
                    </div>
                  </div>
                </div>

                <div className="col-span-1 md:col-span-2 bg-surface border border-slate-800 rounded-2xl p-6">
                  <label className="block text-sm font-medium text-slate-300 mb-2">Video Description</label>
                  <textarea
                    value={videoDesc}
                    onChange={(e) => setVideoDesc(e.target.value)}
                    placeholder="e.g. Dancing energetically to a trendy song while holding the product up to the camera..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl p-4 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent min-h-[160px]"
                  />
                </div>
              </div>

              <button
                onClick={handleGenerateVideo}
                disabled={isVideoGenerating || !videoDesc}
                className="w-full bg-primary hover:bg-primary-hover disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold py-4 px-6 rounded-xl transition-colors flex flex-col items-center justify-center gap-1"
              >
                {isVideoGenerating ? (
                  <>
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Generating TikTok Video...
                    </div>
                    <span className="text-xs text-primary-200 font-normal">{videoProgress}</span>
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <Video className="w-5 h-5" />
                    Generate TikTok Video
                  </div>
                )}
              </button>
            </motion.div>
          )}

          {step === 'VIDEO_RESULT' && (
            <motion.div
              key="result"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8 flex flex-col items-center"
            >
              <div className="text-center">
                <h1 className="text-3xl font-bold mb-2">5. Your TikTok Video</h1>
                <p className="text-slate-400">Ready to go viral!</p>
              </div>

              <div className="w-full max-w-sm bg-black rounded-[2rem] border-8 border-slate-800 overflow-hidden shadow-2xl relative aspect-[9/16]">
                {videoUrl ? (
                  <video 
                    src={videoUrl} 
                    controls 
                    autoPlay 
                    loop 
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-900">
                    <AlertCircle className="w-8 h-8 text-slate-600" />
                  </div>
                )}
              </div>

              <div className="flex gap-4 w-full max-w-sm">
                <button
                  onClick={() => {
                    setStep('SETUP_VIDEO');
                    setVideoDesc('');
                    setVideoUrl(null);
                  }}
                  className="flex-1 bg-surface hover:bg-slate-800 border border-slate-700 text-white font-semibold py-3 px-4 rounded-xl transition-colors"
                >
                  New Video
                </button>
                <button
                  onClick={() => {
                    setStep('SETUP_INFLUENCER');
                    setCreationMode('generate');
                    setUploadedImage(null);
                    setCandidates([]);
                    setSelectedCandidate(null);
                    setProducts([]);
                    setSelectedProduct(null);
                    setVideoDesc('');
                    setVideoUrl(null);
                  }}
                  className="flex-1 bg-primary hover:bg-primary-hover text-white font-semibold py-3 px-4 rounded-xl transition-colors"
                >
                  Start Over
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
