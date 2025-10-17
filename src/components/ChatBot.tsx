"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { chatAPI } from "@/services/apiService";
import DoctorCard from "./DoctorCard";
import ffLogoAi from "@/assets/ff-logo-ai.png";

// Enhanced markdown renderer for chat messages with table support
function renderMarkdown(text: string) {
  const parts: (string | React.ReactElement)[] = [];
  let keyCounter = 0;
  
  // Split by line breaks first
  const lines = text.split('\n');
  let i = 0;
  
  while (i < lines.length) {
    const line = lines[i].trim();
    
    // Check if this is a table (line contains |)
    if (line.includes('|') && line.split('|').length >= 3) {
      // Find the table block
      const tableLines = [];
      let j = i;
      
      // Collect all table lines
      while (j < lines.length && lines[j].trim().includes('|')) {
        const tableLine = lines[j].trim();
        if (tableLine) {
          tableLines.push(tableLine);
        }
        j++;
      }
      
      if (tableLines.length >= 2) {
        // Render table
        const tableElement = renderTable(tableLines, keyCounter);
        if (tableElement) {
          parts.push(tableElement);
        }
        keyCounter += 100; // Reserve space for table keys
        i = j;
        continue;
      }
    }
    
    // Regular line processing (non-table)
    const processedLine = processLineMarkdown(line, keyCounter);
    if (processedLine) {
      parts.push(...processedLine);
      keyCounter += 10;
    }
    
    // Add line break if not the last line and not empty
    if (i < lines.length - 1 && line.trim()) {
      parts.push(<br key={`br-${keyCounter++}`} />);
    }
    
    i++;
  }
  
  return parts.length > 0 ? parts : text;
}

// Process individual line for bold text
function processLineMarkdown(line: string, baseKey: number): (string | React.ReactElement)[] | null {
  if (!line.trim()) return null;
  
  const lineParts: (string | React.ReactElement)[] = [];
  let currentIndex = 0;
  let keyCounter = baseKey;
  
  // Find all **bold** patterns in this line
  const boldRegex = /\*\*(.*?)\*\*/g;
  let match;
  
  while ((match = boldRegex.exec(line)) !== null) {
    // Add text before the match
    if (match.index > currentIndex) {
      lineParts.push(line.slice(currentIndex, match.index));
    }
    
    // Add the bold text
    lineParts.push(
      <strong key={`bold-${keyCounter++}`} className="font-semibold">
        {match[1]}
      </strong>
    );
    
    currentIndex = match.index + match[0].length;
  }
  
  // Add remaining text in the line
  if (currentIndex < line.length) {
    lineParts.push(line.slice(currentIndex));
  }
  
  return lineParts.length > 0 ? lineParts : [line];
}

// Render markdown table
function renderTable(tableLines: string[], baseKey: number) {
  // Parse table data
  const rows = tableLines.map(line => {
    return line.split('|').map(cell => cell.trim()).filter(cell => cell !== '');
  });
  
  if (rows.length < 2) return null;
  
  const headers = rows[0];
  const dataRows = rows.slice(1).filter(row => 
    // Skip separator rows (contain only -, |, spaces)
    !row.every(cell => /^[-|\s]*$/.test(cell))
  );
  
  return (
    <div key={`table-${baseKey}`} className="my-3 overflow-x-auto">
      <table className="w-full text-xs md:text-sm border-collapse border border-slate-600/50 rounded-lg overflow-hidden">
        <thead>
          <tr className="bg-slate-600/30">
            {headers.map((header, index) => (
              <th 
                key={`header-${baseKey}-${index}`}
                className="border border-slate-600/50 px-2 py-1.5 md:px-3 md:py-2 text-left font-semibold text-slate-200"
              >
                {processLineMarkdown(header, baseKey + index * 10) || header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataRows.map((row, rowIndex) => (
            <tr key={`row-${baseKey}-${rowIndex}`} className="hover:bg-slate-700/30">
              {row.map((cell, cellIndex) => (
                <td 
                  key={`cell-${baseKey}-${rowIndex}-${cellIndex}`}
                  className="border border-slate-600/50 px-2 py-1.5 md:px-3 md:py-2 text-slate-100"
                >
                  {processLineMarkdown(cell, baseKey + rowIndex * 100 + cellIndex * 10) || cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Clean markdown syntax from text for speech synthesis
function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1') // Remove **bold** markers, keep content
    .replace(/\*(.*?)\*/g, '$1')     // Remove *italic* markers, keep content
    .replace(/`(.*?)`/g, '$1')       // Remove `code` markers, keep content
    .replace(/#{1,6}\s/g, '')        // Remove # headers
    .replace(/\|/g, ' ')             // Replace table separators with spaces
    .replace(/[-]{2,}/g, ' ')        // Replace table separator lines with spaces
    .replace(/\s+/g, ' ')            // Normalize multiple spaces
    .trim();
}

type Doctor = {
  name: string;
  specialization: string;
  address: string;
  distance?: string;
  availability_by_date?: Record<string, string[]>;
  total_availability?: number;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  type?: "doctor_cards" | "navigation";
  doctors?: Doctor[];
  doctor?: Doctor;
  coordinates?: { lat: number; lng: number };
  specialization?: string;
};

type VoiceOption = {
  id: string;
  displayName: string;
  gender: "Male" | "Female" | "Neutral";
  voiceName: string; // exact name as in speechSynthesis
  rate: number;
  pitch: number;
  volume: number;
};

function useSpeechSynthesis() {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceOptions, setVoiceOptions] = useState<VoiceOption[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<VoiceOption | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  
  // Load user preferences from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedVoiceName = localStorage.getItem('chatbot-voice-name');
      const savedMuted = localStorage.getItem('chatbot-muted');
      
      // saved voice selection will be applied after voices load
      
      if (savedMuted) {
        setIsMuted(JSON.parse(savedMuted));
      }
    }
  }, []);

  // Resolve and update voice list
  useEffect(() => {
    if (!synth) return;
    const loadVoices = () => {
      const all = synth.getVoices() || [];
      setVoices(all);
    };
    loadVoices();
    synth.onvoiceschanged = loadVoices;
    return () => {
      if (synth) synth.onvoiceschanged = null as any;
    };
  }, [synth]);

  // Build curated voice options from available voices
  useEffect(() => {
    if (!voices || voices.length === 0) return;
    const english = voices.filter(v => (v.lang || "").toLowerCase().startsWith("en"));

    const inferGender = (name: string): "Male" | "Female" | "Neutral" => {
      const n = name.toLowerCase();
      const femaleHints = ["zira", "jenny", "aria", "emma", "amy", "salli", "joanna", "linda", "susan", "sarah", "ava", "olivia"];
      const maleHints = ["david", "mark", "guy", "matthew", "brian", "justin", "noah", "liam", "ethan"];
      if (femaleHints.some(h => n.includes(h))) return "Female";
      if (maleHints.some(h => n.includes(h))) return "Male";
      return "Neutral";
    };

    const prettify = (name: string, gender: string): string => {
      // Map to professional first names commonly associated with voices
      const map: Record<string, string> = {
        "zira": "Ava",
        "jenny": "Ava",
        "aria": "Ava",
        "emma": "Emma",
        "salli": "Sally",
        "david": "Noah",
        "mark": "Liam",
        "guy": "Ethan",
        "matthew": "Matthew",
        "brian": "Brian"
      };
      const key = Object.keys(map).find(k => name.toLowerCase().includes(k));
      if (key) return map[key];
      // fallback to first token of system voice name
      const base = name.replace(/Microsoft|Desktop|English|\(|\)|United|States|Natural|Voice/gi, "").trim();
      const token = base.split(/[-,]/)[0].trim();
      if (token) return token;
      return gender === "Female" ? "Ava" : gender === "Male" ? "Noah" : "Alex";
    };

    const curated: VoiceOption[] = english.map(v => {
      const gender = inferGender(v.name || "");
      const displayName = prettify(v.name || "", gender);
      // Set subtle defaults per gender
      const config = gender === "Female"
        ? { rate: 1.05, pitch: 1.1, volume: 1.0 }
        : gender === "Male"
        ? { rate: 0.95, pitch: 0.9, volume: 1.0 }
        : { rate: 1.0, pitch: 1.0, volume: 1.0 };
      return {
        id: `${v.name}|${v.lang}`,
        displayName: `${displayName} (${gender})`,
        gender,
        voiceName: v.name,
        ...config
      } as VoiceOption;
    });

    // unique by voiceName
    const unique = Array.from(new Map(curated.map(c => [c.voiceName, c])).values());
    // Default pick: a female English voice if available, else first
    const defaultPick = unique.find(v => v.gender === "Female") || unique[0] || null;

    setVoiceOptions(unique);

    // Apply saved selection if present
    const savedVoiceName = typeof window !== "undefined" ? localStorage.getItem('chatbot-voice-name') : null;
    if (savedVoiceName) {
      const found = unique.find(v => v.voiceName === savedVoiceName);
      setSelectedVoice(found || defaultPick);
    } else {
      setSelectedVoice(defaultPick);
    }
  }, [voices]);

  const speak = (text: string) => {
    if (!synth || isMuted) return;
    const utter = new SpeechSynthesisUtterance(text);
    const active = selectedVoice || voiceOptions[0] || null;
    if (active) {
      utter.rate = active.rate;
      utter.pitch = active.pitch;
      utter.volume = active.volume;
    }
    utter.lang = "en-US";
    const all = synth.getVoices();
    const found = active ? all.find(v => v.name === active.voiceName) : undefined;
    if (found) utter.voice = found;
    synth.cancel();
    synth.speak(utter);
  };
  
  const stop = () => synth?.cancel();
  
  const toggleMute = () => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    localStorage.setItem('chatbot-muted', JSON.stringify(newMuted));
    if (newMuted) stop();
  };
  
  const changeVoice = (opt: VoiceOption) => {
    setSelectedVoice(opt);
    localStorage.setItem('chatbot-voice-name', opt.voiceName);
  };
  
  return { 
    speak, 
    stop, 
    isMuted, 
    toggleMute, 
    selectedVoice, 
    changeVoice, 
    availableVoices: voiceOptions 
  };
}

function useSpeechRecognition(enabled: boolean) {
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState("");
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e: any) => {
      let transcript = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      setResult(transcript);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
  }, []);

  const start = () => {
    if (!enabled) return;
    setResult("");
    try {
      recognitionRef.current?.start();
      setListening(true);
    } catch {}
  };
  const stop = () => {
    try { recognitionRef.current?.stop(); } catch {}
    setListening(false);
  };
  return { listening, result, start, stop };
}

export default function ChatBot() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showSoundSettings, setShowSoundSettings] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const { speak, stop, isMuted, toggleMute, selectedVoice, changeVoice, availableVoices } = useSpeechSynthesis();
  const recognitionAvailable = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }, []);
  const { listening, result, start, stop: stopListening } = useSpeechRecognition(recognitionAvailable);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [messages, open]);

  useEffect(() => {
    if (listening && result) {
      setInput(result);
    }
  }, [result, listening]);

  // Handle Escape key to close ChatBot
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        toggleOpen();
      }
    };
    
    if (open) {
      document.addEventListener("keydown", handleEscape);
      return () => document.removeEventListener("keydown", handleEscape);
    }
  }, [open]);

  // Function to detect if user is asking for doctor appointments (client-side fallback)
  const isDoctorAppointmentRequest = (message: string) => {
    const lowerMessage = message.toLowerCase();
    const appointmentKeywords = ['appointment', 'book', 'schedule', 'doctor', 'physician', 'specialist', 'consultation', 'visit'];
    const doctorKeywords = ['doctor', 'dr', 'physician', 'specialist', 'cardiologist', 'neurologist', 'pediatrician', 'dermatologist', 'psychiatrist', 'orthopedic', 'general practitioner', 'gp'];
    
    return appointmentKeywords.some(keyword => lowerMessage.includes(keyword)) && 
           doctorKeywords.some(keyword => lowerMessage.includes(keyword));
  };

  // Function to detect if user is asking for navigation to a doctor (client-side fallback)
  const isDoctorNavigationRequest = (message: string) => {
    const lowerMessage = message.toLowerCase();
    const navigationKeywords = ['navigate', 'navigation', 'directions', 'route', 'routes', 'how to get', 'where is', 'location', 'address', 'map', 'way to', 'path to', 'drive to', 'go to'];
    const doctorKeywords = ['doctor', 'dr', 'physician', 'specialist', 'cardiologist', 'neurologist', 'pediatrician', 'dermatologist', 'psychiatrist', 'orthopedic', 'general practitioner', 'gp', 'sarah', 'chen', 'michael', 'rodriguez', 'jennifer', 'walsh', 'david', 'kim'];
    
    return navigationKeywords.some(keyword => lowerMessage.includes(keyword)) && 
           doctorKeywords.some(keyword => lowerMessage.includes(keyword));
  };

  // Sample doctors for development
  const getSampleDoctors = () => [
    {
      name: 'Dr. Sarah Chen',
      specialization: 'Cardiologist',
      address: '123 Collins St, Melbourne VIC 3000',
      distance: '2.5 km away',
      availability_by_date: {
        '2025-01-15': ['9:00 AM', '11:30 AM', '2:00 PM'],
        '2025-01-16': ['10:00 AM', '1:00 PM', '3:30 PM'],
        '2025-01-17': ['9:30 AM', '2:30 PM']
      },
      total_availability: 8
    },
    {
      name: 'Dr. Michael Rodriguez',
      specialization: 'General Practitioner',
      address: '456 Bourke St, Melbourne VIC 3000',
      distance: '1.8 km away',
      availability_by_date: {
        '2025-01-15': ['8:00 AM', '10:00 AM', '12:00 PM', '4:00 PM'],
        '2025-01-16': ['9:00 AM', '11:00 AM', '3:00 PM'],
        '2025-01-17': ['8:30 AM', '1:30 PM', '5:00 PM']
      },
      total_availability: 10
    }
  ];

  // Sample doctor for navigation
  const getSampleDoctorForNavigation = () => ({
    name: 'Dr. Sarah Chen',
    specialization: 'Cardiologist',
    address: '123 Collins St, Melbourne VIC 3000',
    distance: '2.5 km away',
    coordinates: { lat: -37.8136, lng: 144.9631 }
  });

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: "user", content: trimmed };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setLoading(true);
    
    // Check for doctor appointment request (client-side fallback)
    const isDoctorRequest = isDoctorAppointmentRequest(trimmed);
    const isNavigationRequest = isDoctorNavigationRequest(trimmed);
    
    console.log('Message analysis:', {
      message: trimmed,
      isDoctorRequest,
      isNavigationRequest
    });
    
    try {
      const payload = [...messages, userMsg].map(({ role, content }) => ({ role, content }));
      const res = await chatAPI.send(payload);
      
      console.log('Chat API response:', res);
      
      // Handle different response types
      if (res.type === 'navigation' || (isNavigationRequest && !res.type)) {
        // Use backend data if available, otherwise use sample data for development
        const doctor = res.doctor || getSampleDoctorForNavigation();
        const coordinates = res.coordinates || doctor.coordinates;
        
        const assistantMsg: ChatMessage = { 
          id: crypto.randomUUID(), 
          role: "assistant", 
          content: res.text || `Here are the directions to ${doctor.name}:\n\n**${doctor.name}** - ${doctor.specialization}\n📍 **Address:** ${doctor.address}\n🚗 **Distance:** ${doctor.distance}\n\nClick "Navigate Now" to open directions in your map app.`,
          type: 'navigation',
          doctor: doctor,
          coordinates: coordinates
        };
        setMessages((m) => [...m, assistantMsg]);
      } else if (res.type === 'doctor_cards' || (isDoctorRequest && !res.type)) {
        // Use backend data if available, otherwise use sample data for development
        const doctors = res.doctors && res.doctors.length > 0 ? res.doctors : getSampleDoctors();
        const specialization = res.specialization || 'doctors';
        
        const assistantMsg: ChatMessage = { 
          id: crypto.randomUUID(), 
          role: "assistant", 
          content: res.text || `Found ${doctors.length} available ${specialization}. Click on any card to book an appointment:`,
          type: 'doctor_cards',
          doctors: doctors,
          specialization: specialization
        };
        setMessages((m) => [...m, assistantMsg]);
      } else {
        const assistantMsg: ChatMessage = { 
          id: crypto.randomUUID(), 
          role: "assistant", 
          content: res.text || "I'm here to help! How can I assist you today?"
        };
        setMessages((m) => [...m, assistantMsg]);
      }
      
      if (res.text) speak(cleanTextForSpeech(res.text));
    } catch (e: any) {
      console.error('Chat API error:', e);
      
      // If it's a doctor request and there's an error, show sample cards anyway
      if (isDoctorRequest) {
        const assistantMsg: ChatMessage = { 
          id: crypto.randomUUID(), 
          role: "assistant", 
          content: "I found some available doctors for you. Click on any card to book an appointment:",
          type: 'doctor_cards',
          doctors: getSampleDoctors(),
          specialization: 'doctors'
        };
        setMessages((m) => [...m, assistantMsg]);
      } else if (isNavigationRequest) {
        const doctor = getSampleDoctorForNavigation();
        const assistantMsg: ChatMessage = { 
          id: crypto.randomUUID(), 
          role: "assistant", 
          content: `Here are the directions to ${doctor.name}:\n\n**${doctor.name}** - ${doctor.specialization}\n📍 **Address:** ${doctor.address}\n🚗 **Distance:** ${doctor.distance}\n\nClick "Navigate Now" to open directions in your map app.`,
          type: 'navigation',
          doctor: doctor,
          coordinates: doctor.coordinates
        };
        setMessages((m) => [...m, assistantMsg]);
      } else {
        let errorMessage = "I'm having trouble connecting right now. Please try again in a moment.";
        
        if (e?.message?.includes('fetch')) {
          errorMessage = "Unable to connect to the server. Please check your internet connection and try again.";
        } else if (e?.message?.includes('timeout')) {
          errorMessage = "The request timed out. Please try again.";
        } else if (e?.message) {
          errorMessage = e.message;
        }
        
        const assistantMsg: ChatMessage = { 
          id: crypto.randomUUID(), 
          role: "assistant", 
          content: errorMessage
        };
        setMessages((m) => [...m, assistantMsg]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  const handleDoctorCardClick = (doctor: Doctor) => {
    // Navigate to the navigation page with doctor pre-selected
    const doctorParam = encodeURIComponent(doctor.name);
    router.push(`/navigation?doctor=${doctorParam}`);
    setOpen(false); // Close the chatbot
  };

  const handleNavigateClick = (coordinates: { lat: number; lng: number }, address: string) => {
    // Try to open in Google Maps app first, fallback to web
    const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${coordinates.lat},${coordinates.lng}`;
    const appleMapsUrl = `http://maps.apple.com/?daddr=${coordinates.lat},${coordinates.lng}`;
    
    // Detect if user is on iOS
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    
    if (isIOS) {
      // Try Apple Maps first on iOS
      window.open(appleMapsUrl, '_blank');
    } else {
      // Use Google Maps for other platforms
      window.open(googleMapsUrl, '_blank');
    }
  };

  // Handle swipe down to close on mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientY);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientY);
  };

  const handleTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    const isDownSwipe = distance < -50; // Swipe down threshold
    
    if (isDownSwipe) {
      toggleOpen();
    }
  };

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (!next) {
      stop();
      stopListening();
      setShowSoundSettings(false); // Close sound settings when closing
    }
  };

  return (
    <div>
      {/* Floating button */}
      <button
        aria-label="Open AI Assistant"
        onClick={toggleOpen}
        className="fixed right-5 bottom-20 md:bottom-5 w-14 h-14 rounded-full text-white border-none cursor-pointer z-50 flex items-center justify-center transition-all duration-300 hover:scale-105 bg-[rgb(73,28,124)] shadow-[0_8px_32px_rgba(73,28,124,0.35),_0_0_0_1px_rgba(255,255,255,0.08)]"
      >
        {open ? (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        )}
      </button>

      {/* Backdrop */}
      {open && (
        <div 
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 md:hidden"
          onClick={toggleOpen}
        />
      )}

      {/* Panel */}
      {open && (
        <div 
          className="fixed inset-x-2 bottom-20 md:inset-x-4 md:right-5 md:left-auto md:bottom-20 md:w-96 max-w-[calc(100vw-1rem)] md:max-w-[calc(100vw-2.5rem)] h-[calc(100vh-6rem)] md:h-[600px] max-h-[calc(100vh-5rem)] md:max-h-[calc(100vh-6rem)] bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-slate-100 rounded-2xl shadow-2xl overflow-hidden z-50 flex flex-col border border-slate-700/50 backdrop-blur-sm"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {/* Swipe Handle (Mobile Only) */}
          <div className="md:hidden flex justify-center pt-2 pb-1">
            <div className="w-8 h-1 bg-slate-600 rounded-full"></div>
          </div>
          
          {/* Header */}
          <div className="flex items-center justify-between p-3 md:p-4 border-b border-slate-700/50 bg-gradient-to-r from-slate-800/50 to-slate-700/50">
            <div className="flex items-center space-x-2 md:space-x-3 min-w-0 flex-1">
              <div className="w-6.5 h-6.5 md:w-8 md:h-8 rounded-full bg-white/5 flex items-center justify-center flex-shrink-0 p-1">
                <Image
                  src={ffLogoAi}
                  alt="FarmaForce AI"
                  width={35}
                  height={35}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white text-sm md:text-base truncate">FarmaForce Assistant</div>
                <div className="text-xs text-slate-400 truncate">
                  {recognitionAvailable ? "Voice enabled" : "Voice unavailable"}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-1 md:space-x-2 flex-shrink-0">
              {/* Sound Settings Button */}
              <button
                onClick={() => setShowSoundSettings(!showSoundSettings)}
                className="p-1.5 md:p-2 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 transition-colors"
                title="Sound Settings"
              >
                <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
              {/* Mute/Unmute Button */}
              <button
                onClick={toggleMute}
                className={`p-1.5 md:p-2 rounded-lg transition-colors ${
                  isMuted 
                    ? "bg-red-600/20 hover:bg-red-600/30 text-red-400" 
                    : "bg-green-600/20 hover:bg-green-600/30 text-green-400"
                }`}
                title={isMuted ? "Unmute Assistant" : "Mute Assistant"}
              >
                {isMuted ? (
                  <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 14.14M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  </svg>
                )}
              </button>
              
              {/* Close Button */}
              <button
                onClick={toggleOpen}
                className="p-1.5 md:p-2 rounded-lg bg-slate-700/50 hover:bg-slate-600/50 text-slate-300 hover:text-white transition-colors"
                title="Close Assistant"
              >
                <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Sound Settings Panel */}
          {showSoundSettings && (
            <div className="p-3 md:p-4 bg-slate-800/50 border-b border-slate-700/50">
              <div className="space-y-3">
                <div className="text-sm font-medium text-slate-300">Assistant Voice</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-32 md:max-h-40 overflow-y-auto pr-1">
                  {availableVoices.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => changeVoice(opt)}
                      className={`p-2 rounded-lg text-xs text-left transition-colors ${
                        selectedVoice && selectedVoice.id === opt.id
                          ? "bg-blue-600 text-white"
                          : "bg-slate-700/50 text-slate-300 hover:bg-slate-600/50"
                      }`}
                      title={opt.voiceName}
                    >
                      <div className="font-medium truncate">{opt.displayName}</div>
                      <div className="text-[10px] opacity-80 truncate">{opt.voiceName}</div>
                    </button>
                  ))}
                </div>
                <div className="text-xs text-slate-400 truncate">
                  Current: {selectedVoice ? selectedVoice.displayName : "System Default"} • {isMuted ? "Muted" : "Active"}
                </div>
              </div>
            </div>
          )}

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-2 md:p-3 lg:p-4 space-y-2 md:space-y-3 lg:space-y-4">
            {messages.length === 0 && (
              <div className="text-center py-6 md:py-8 px-2">
                <div className="w-12 h-12 md:w-16 md:h-16 mx-auto mb-3 md:mb-4 rounded-full bg-gradient-to-br from-blue-500/20 to-purple-600/20 flex items-center justify-center">
                  <svg className="w-6 h-6 md:w-8 md:h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                </div>
                <div className="text-slate-400 text-sm leading-relaxed">
                  Ask about performance, trends, doctors, or navigation.
                </div>
                <div className="text-slate-500 text-xs mt-1 leading-relaxed">
                  Try "Book a doctor appointment" or "Find a cardiologist"
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`${
                    m.type === "doctor_cards" ? "max-w-[95%] md:max-w-[90%]" : "max-w-[85%] md:max-w-[80%]"
                  } rounded-2xl px-3 py-2 md:px-4 md:py-3 text-sm md:text-base ${
                    m.role === "user"
                      ? "bg-gradient-to-br from-blue-600 to-blue-700 text-white"
                      : "bg-slate-700/50 text-slate-100 border border-slate-600/50"
                  }`}
                  style={{ whiteSpace: "pre-wrap", lineHeight: 1.4 }}
                >
                  {m.role === "assistant" ? renderMarkdown(m.content) : m.content}
                  
                  {/* Render doctor cards if this is a doctor_cards message */}
                  {m.type === "doctor_cards" && m.doctors && (
                    <div className="mt-2 md:mt-3 space-y-1.5 md:space-y-2">
                      {m.doctors.map((doctor, index) => (
                        <DoctorCard
                          key={`${m.id}-doctor-${index}`}
                          doctor={doctor}
                          onClick={handleDoctorCardClick}
                        />
                      ))}
                    </div>
                  )}

                  {/* Render navigation button if this is a navigation message */}
                  {m.type === "navigation" && m.coordinates && (
                    <div className="mt-3">
                      <button
                        onClick={() => handleNavigateClick(m.coordinates!, m.doctor?.address || '')}
                        className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white font-semibold py-3 px-4 rounded-xl transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center space-x-2 shadow-lg"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                        </svg>
                        <span>Navigate Now</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-slate-700/50 rounded-2xl px-4 py-3 border border-slate-600/50">
                  <div className="flex items-center space-x-2">
                    <div className="flex space-x-1">
                      <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: "0.1s" }}></div>
                      <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
                    </div>
                    <span className="text-slate-400 text-sm">
                      {messages.length > 0 && (
                        messages[messages.length - 1]?.content?.toLowerCase().includes('navigate') ||
                        messages[messages.length - 1]?.content?.toLowerCase().includes('navigation') ||
                        messages[messages.length - 1]?.content?.toLowerCase().includes('directions')
                      ) 
                        ? 'Getting directions...' 
                        : messages.length > 0 && (
                          messages[messages.length - 1]?.content?.toLowerCase().includes('doctor') || 
                          messages[messages.length - 1]?.content?.toLowerCase().includes('appointment')
                        )
                        ? 'Searching for doctors...' 
                        : 'Thinking...'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Input Area */}
          <div className="p-2 md:p-3 lg:p-4 border-t border-slate-700/50 bg-slate-800/30">
            <div className="flex items-center space-x-1.5 md:space-x-2">
              <div className="flex-1 relative">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={listening ? "Listening..." : "Type your message..."}
                  className="w-full bg-slate-700/50 text-slate-100 border border-slate-600/50 rounded-xl px-3 py-2 md:px-4 md:py-2.5 lg:py-3 pr-8 md:pr-10 lg:pr-12 text-sm md:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50 transition-colors"
                />
                {listening && (
                  <div className="absolute right-2.5 md:right-3 top-1/2 transform -translate-y-1/2">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></div>
                  </div>
                )}
              </div>
              {recognitionAvailable && (
                <button
                  onClick={() => (listening ? stopListening() : start())}
                  className={`relative p-2 md:p-2.5 lg:p-3 rounded-xl transition-colors overflow-visible ${
                    listening
                      ? "bg-red-600 hover:bg-red-700 text-white"
                      : "bg-slate-600 hover:bg-slate-500 text-slate-200"
                  }`}
                  title={listening ? "Stop listening" : "Start voice input"}
                >
                  {listening && (
                    <>
                      <span className="absolute inset-0 m-0 rounded-xl bg-red-500/30 animate-ping"></span>
                      <span className="absolute -inset-1 rounded-2xl border border-red-400/40"></span>
                    </>
                  )}
                  <div className="relative flex items-center justify-center">
                    <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                    {listening && (
                      <div className="ml-1.5 md:ml-2 flex items-end space-x-0.5">
                        <span className="w-0.5 h-1.5 md:h-2 bg-white/90 rounded-sm animate-bounce" style={{animationDelay:'0ms'}}></span>
                        <span className="w-0.5 h-2 md:h-3 bg-white/80 rounded-sm animate-bounce" style={{animationDelay:'100ms'}}></span>
                        <span className="w-0.5 h-1.5 md:h-2 bg-white/70 rounded-sm animate-bounce" style={{animationDelay:'200ms'}}></span>
                      </div>
                    )}
                  </div>
                </button>
              )}
              <button
                onClick={() => send(input)}
                disabled={!input.trim() || loading}
                className="p-2 md:p-2.5 lg:p-3 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 disabled:from-slate-600 disabled:to-slate-600 text-white rounded-xl transition-all duration-200 disabled:cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5 md:w-4 md:h-4 transform -rotate-270" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



