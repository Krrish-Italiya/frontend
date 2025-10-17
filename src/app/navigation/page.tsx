"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import "leaflet/dist/leaflet.css";
import blueLogo from "@/assets/blue logo.png";
import bellIcon from "@/assets/Bell Icon.svg";
import messageIcon from "@/assets/Message Icon.svg";
import Sidebar from "@/components/Sidebar";
import clockIcon from "@/assets/Clock icon.svg";
import TimePin from "@/assets/Timepin Icon.svg";

// Using Leaflet directly to avoid React 18 peer dependency constraints

interface Location {
  address: string;
  city: string;
  lat: number;
  lng: number;
}

interface Appointment {
  id: string;
  doctorName: string;
  specialty: string;
  time: string; // ISO
  location: Location;
  avatar?: string;
}

interface SavedLocation {
  _id: string;
  doctorId: string;
  label: string;
  category: string;
  lat: number;
  lng: number;
}

export default function NavigationSchedulingPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [nextAppointment, setNextAppointment] = useState<Appointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any | null>(null);
  const leafletRef = useRef<any | null>(null);
  const [leafletReady, setLeafletReady] = useState(false);
  const [currentMonth, setCurrentMonth] = useState<Date>(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const [showMonthYearPicker, setShowMonthYearPicker] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [showAccessibilityList, setShowAccessibilityList] = useState(false);
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [searchSpecialization, setSearchSpecialization] = useState("");
  const [searchPostcode, setSearchPostcode] = useState("");
  const [searchingDoctors, setSearchingDoctors] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<any>(null);
  const [selectedAppointmentDate, setSelectedAppointmentDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [expandedDoctorId, setExpandedDoctorId] = useState<string | null>(null);
  const [visibleDatesCount, setVisibleDatesCount] = useState<Record<string, number>>({});
  const [isDataCached, setIsDataCached] = useState<boolean>(false);
  const [lastScraped, setLastScraped] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

  // Close expanded date when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.date-expand-container')) {
        setExpandedDoctorId(null);
        setExpandedDate(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Function to handle card expansion
  const handleCardClick = (doctorId: string) => {
    if (expandedCardId === doctorId) {
      setExpandedCardId(null);
    } else {
      setExpandedCardId(doctorId);
    }
  };

  // Function to navigate to location using Google Maps
  const navigateToLocation = (address: string, lat?: number, lng?: number) => {
    const openWithUrl = (url: string) => {
      if (typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    };

    if (lat && lng) {
      // Use coordinates if available
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            const url = `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${lat},${lng}&travelmode=driving`;
            openWithUrl(url);
          },
          () => {
            const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
            openWithUrl(url);
          },
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
      } else {
        const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
        openWithUrl(url);
      }
    } else {
      // Use address if coordinates not available
      const encodedAddress = encodeURIComponent(address);
      const url = `https://www.google.com/maps/search/?api=1&query=${encodedAddress}`;
      openWithUrl(url);
    }
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`${apiBase}/api/schedule/appointments`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!json.success) throw new Error("Failed to load schedule");
        setAppointments(json.data.appointments || []);
        setNextAppointment(json.data.nextAppointment || null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load data");
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [apiBase]);

  // Filter appointments for selected date (if any)
  const appointmentsForSelectedDate = useMemo(() => {
    if (!selectedDate) return appointments;
    const y = selectedDate.getFullYear();
    const m = selectedDate.getMonth();
    const d = selectedDate.getDate();
    return appointments.filter(a => {
      const dt = new Date(a.time);
      return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d;
    });
  }, [appointments, selectedDate]);

  // Compute effective next appointment based on either selected date list or overall
  const effectiveNextAppointment = useMemo(() => {
    const list = appointmentsForSelectedDate.length > 0 ? appointmentsForSelectedDate : appointments;
    if (list.length === 0) return null;
    return [...list].sort((a, b) => +new Date(a.time) - +new Date(b.time))[0];
  }, [appointments, appointmentsForSelectedDate]);

  const center = useMemo(() => {
    if (selectedAppointment) return [selectedAppointment.location.lat, selectedAppointment.location.lng] as [number, number];
    // Default to Melbourne CBD
    return [-37.8136, 144.9631] as [number, number];
  }, [selectedAppointment]);

  // Initialize Leaflet map once (client-only dynamic import)
  useEffect(() => {
    let isMounted = true;
    const initMap = async () => {
      if (!mapRef.current || typeof window === 'undefined') return;
      if (leafletMapRef.current) return;
      if (!leafletRef.current) {
        const mod: any = await import('leaflet');
        leafletRef.current = mod.default ?? mod;
      }
      const L = leafletRef.current;
      if (!isMounted) return;
      const map = L.map(mapRef.current).setView(center, 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
      leafletMapRef.current = map;
      setLeafletReady(true);
    };
    initMap();
    return () => {
      isMounted = false;
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

  // Keep selected appointment synced with current list (default to earliest)
  useEffect(() => {
    if (effectiveNextAppointment) {
      setSelectedAppointment(effectiveNextAppointment);
    } else {
      setSelectedAppointment(null);
    }
  }, [effectiveNextAppointment]);

  // Update center when selected appointment changes
  useEffect(() => {
    if (leafletMapRef.current) {
      leafletMapRef.current.setView(center, 13);
    }
  }, [center]);

  // Render only the selected appointment with a highlighted pin
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;
    const L = leafletRef.current;
    if (!L) return;
    const layerGroup = L.layerGroup().addTo(map);
    if (selectedAppointment) {
      const { lat, lng } = selectedAppointment.location;
      const pinIcon = L.divIcon({
        className: "",
        html: `
          <div style="position: relative; transform: translate(-50%, -100%);">
            <svg width="28" height="36" viewBox="0 0 24 24" fill="#7c3aed" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 3px rgba(0,0,0,0.3))">
              <path d="M12 2C7.582 2 4 5.582 4 10c0 5.25 6.5 12 8 12s8-6.75 8-12c0-4.418-3.582-8-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z"/>
            </svg>
          </div>
        `,
        iconSize: [28, 36],
        iconAnchor: [14, 36]
      });
      const marker = L.marker([lat, lng], { icon: pinIcon, zIndexOffset: 1000 }).addTo(layerGroup);
      marker.bindPopup(
        `<div style=\"font-weight:600\">${selectedAppointment.doctorName}</div>` +
        `<div style=\"font-size:12px;color:#4b5563\">${selectedAppointment.location.address}</div>` +
        `<div style=\"font-size:12px;color:#4b5563\">${formatTime(selectedAppointment.time)}</div>`
      );
      setTimeout(() => marker.openPopup(), 250);
    }
    return () => {
      map.removeLayer(layerGroup);
    };
  }, [selectedAppointment, leafletReady]);

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    const h = d.getHours();
    const m = d.getMinutes().toString().padStart(2, '0');
    const hour12 = ((h + 11) % 12) + 1;
    const ampm = h >= 12 ? 'PM' : 'AM';
    return `${hour12}:${m} ${ampm}`;
  };

  const startNavigation = () => {
    if (!selectedAppointment) return;
    const destLat = selectedAppointment.location.lat;
    const destLng = selectedAppointment.location.lng;

    const openWithUrl = (url: string) => {
      if (typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    };

    // Try to include current location when permission is granted; fallback to Google Maps auto-detect
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const url = `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${destLat},${destLng}&travelmode=driving`;
          openWithUrl(url);
        },
        () => {
          const url = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}&travelmode=driving`;
          openWithUrl(url);
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    } else {
      const url = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}&travelmode=driving`;
      openWithUrl(url);
    }
  };

  const fetchSavedLocations = async (doctorId: string) => {
    try {
      setLoadingLocations(true);
      const res = await fetch(`${apiBase}/api/navigation/locations?doctorId=${encodeURIComponent(doctorId)}`);
      const data = await res.json();
      if (data.success) {
        setSavedLocations(data.data || []);
      } else {
        setSavedLocations([]);
      }
    } catch (e) {
      console.error('Failed to fetch saved locations:', e);
      setSavedLocations([]);
    } finally {
      setLoadingLocations(false);
    }
  };

  const showLocationOnMap = (location: SavedLocation) => {
    if (!leafletMapRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    const map = leafletMapRef.current;
    
    // Center map on the saved location
    map.setView([location.lat, location.lng], 16);
    
    // Add a marker for the saved location
    const locationIcon = L.divIcon({
      className: "custom-location-icon",
      html: `
        <div style="position: relative;">
          <div style="
            width: 16px; 
            height: 16px; 
            background: #10b981; 
            border: 2px solid white; 
            border-radius: 50%; 
            position: absolute; 
            top: -8px; 
            left: -8px;
            box-shadow: 0 2px 6px rgba(0,0,0,0.3);
            z-index: 1000;
          "></div>
        </div>
      `,
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });
    
    const marker = L.marker([location.lat, location.lng], { icon: locationIcon, zIndexOffset: 1000 }).addTo(map);
    marker.bindPopup(`
      <div style="font-weight:600">${location.label}</div>
      <div style="font-size:12px;color:#4b5563">${location.category}</div>
    `);
    marker.openPopup();
  };

  const handleHotDocSearch = async (forceRefresh = false) => {
    if (!searchSpecialization || !searchPostcode) return;
    
    setSearchingDoctors(true);
    setSearchResults([]);
    setIsDataCached(false);
    setLastScraped(null);
    
    try {
      const endpoint = forceRefresh ? '/api/hotdoc/refresh' : '/api/hotdoc/search';
      const response = await fetch(`${apiBase}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          specialization: searchSpecialization,
          postcode: searchPostcode,
          ...(forceRefresh && { forceRefresh: true })
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        console.log('🔍 HotDoc Search Results:', data.doctors);
        console.log('🔍 Doctors found:', data.doctors?.length || 0);
        console.log('🔍 Search Status:', data.message);
        console.log('🔍 Data cached:', data.cached);
        
        if (data.doctors && data.doctors.length > 0) {
          console.log('🔍 First doctor data:', data.doctors[0]);
          console.log('🔍 First doctor availability:', data.doctors[0].availability_by_date);
          
          // Log detailed availability information
          const totalSlots = data.doctors.reduce((sum: number, doctor: any) => 
            sum + (doctor.total_availability || 0), 0);
          console.log('🔍 Total availability slots found:', totalSlots);
          console.log('🔍 Scraping completed - all predictors expanded');
        }
        
        setSearchResults(data.doctors || []);
        setIsDataCached(data.cached || false);
        setLastScraped(data.lastScraped ? new Date(data.lastScraped) : null);
      } else {
        console.error('Search failed:', response.statusText);
        setSearchResults([]);
      }
    } catch (error) {
      console.error('Search error:', error);
      setSearchResults([]);
    } finally {
      setSearchingDoctors(false);
      setRefreshing(false);
    }
  };

  const handleRefreshData = async () => {
    if (!searchSpecialization || !searchPostcode) return;
    
    setRefreshing(true);
    await handleHotDocSearch(true);
  };

  // Sort doctors by first available appointment date with tomorrow priority
  const sortDoctorsByFirstAppointment = (doctors: any[]) => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    
    // Create multiple possible tomorrow date formats
    const tomorrowFormats = [
      tomorrow.toISOString().split('T')[0], // YYYY-MM-DD
      tomorrow.toLocaleDateString('en-GB'), // DD/MM/YYYY
      tomorrow.toLocaleDateString('en-US'), // MM/DD/YYYY
      tomorrow.toDateString(), // Day Month DD YYYY
      tomorrow.toString().split(' ')[0] + ', ' + tomorrow.toString().split(' ')[1] + ' ' + tomorrow.toString().split(' ')[2] // Day, Month DD
    ];
    
    console.log('🔍 Tomorrow formats:', tomorrowFormats);
    console.log('🔍 Available dates in first doctor:', Object.keys(doctors[0]?.availability_by_date || {}));
    
    return [...doctors].sort((a, b) => {
      const aDates = Object.keys(a.availability_by_date || {});
      const bDates = Object.keys(b.availability_by_date || {});
      
      if (aDates.length === 0 && bDates.length === 0) return 0;
      if (aDates.length === 0) return 1;
      if (bDates.length === 0) return -1;
      
      // Check if doctors have tomorrow appointments (check for "Tomorrow" text or date matches)
      const aHasTomorrow = aDates.some(date => {
        // Check for "Tomorrow" text
        if (date.toLowerCase().includes('tomorrow')) return true;
        
        // Check for date matches
        return tomorrowFormats.some(format => {
          const dateObj = new Date(date);
          const formatObj = new Date(format);
          return !isNaN(dateObj.getTime()) && !isNaN(formatObj.getTime()) && 
                 dateObj.toDateString() === formatObj.toDateString();
        });
      });
      
      const bHasTomorrow = bDates.some(date => {
        // Check for "Tomorrow" text
        if (date.toLowerCase().includes('tomorrow')) return true;
        
        // Check for date matches
        return tomorrowFormats.some(format => {
          const dateObj = new Date(date);
          const formatObj = new Date(format);
          return !isNaN(dateObj.getTime()) && !isNaN(formatObj.getTime()) && 
                 dateObj.toDateString() === formatObj.toDateString();
        });
      });
      
      console.log(`🔍 Doctor ${a.name}: hasTomorrow=${aHasTomorrow}, dates=${aDates}`);
      console.log(`🔍 Doctor ${b.name}: hasTomorrow=${bHasTomorrow}, dates=${bDates}`);
      
      // Tomorrow appointments get highest priority
      if (aHasTomorrow && !bHasTomorrow) return -1;
      if (!aHasTomorrow && bHasTomorrow) return 1;
      
      // If both or neither have tomorrow, sort by earliest date
      const aEarliest = new Date(Math.min(...aDates.map(date => {
        const d = new Date(date);
        return isNaN(d.getTime()) ? Infinity : d.getTime();
      }).filter(time => time !== Infinity)));
      
      const bEarliest = new Date(Math.min(...bDates.map(date => {
        const d = new Date(date);
        return isNaN(d.getTime()) ? Infinity : d.getTime();
      }).filter(time => time !== Infinity)));
      
      return aEarliest.getTime() - bEarliest.getTime();
    });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Header */}
      <div className="bg-white px-4 py-3 flex items-center justify-between shadow-sm">
        <button 
          className="p-1"
          onClick={() => setSidebarOpen(true)}
        >
          <svg
            className="w-6 h-6 text-gray-600"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>

        <div className="flex items-center justify-center flex-1">
          <Link href="/dashboard" aria-label="Go to dashboard">
            <Image src={blueLogo} alt="farmaforce" className="h-8 w-auto" />
          </Link>
        </div>

        <div className="flex items-center space-x-1">
          <Link href="/alerts" aria-label="Go to alerts" className="p-1">
            <Image src={bellIcon} alt="Notifications" className="w-6 h-6" />
          </Link>
          <Link href="/communication" aria-label="Go to communication" className="p-1">
            <Image src={messageIcon} alt="Messages" className="w-6 h-6" />
          </Link>
        </div>
      </div>

      {/* Page Content */}
      <div className="px-4 py-4 space-y-4 overflow-hidden">
        <h1 className="text-sm font-semibold text-gray-700">Navigation & Scheduling</h1>

        {/* Calendar */}
        <div className="bg-white rounded-xl border border-[rgba(73,28,124,0.88)]  p-3">
          <div className="flex items-center justify-between mb-2 relative">
            <button
              className="text-sm font-semibold text-[rgba(73,28,124,0.88)] hover:text-[#491C7C]"
              onClick={() => setShowMonthYearPicker(v => !v)}
            >
              {currentMonth.toLocaleString(undefined, { month: 'long', year: 'numeric' })}
            </button>
            <div className="flex items-center gap-2 text-gray-500">
              <button className="p-1 hover:text-gray-700" onClick={() => setCurrentMonth(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))}>‹</button>
              <button className="p-1 hover:text-gray-700" onClick={() => setCurrentMonth(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))}>›</button>
              <button className="p-1 hover:text-gray-700" onClick={() => { const t=new Date(); t.setDate(1); setCurrentMonth(t); setSelectedDate(new Date()); }}>●</button>
            </div>

            {showMonthYearPicker && (
              <div className="absolute z-20 top-8 left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-lg p-3">
                <div className="grid grid-cols-2 gap-3">
                  {/* Months */}
                  <div>
                    <div className="text-xs font-medium text-gray-500 mb-2">Month</div>
                    <div className="grid grid-cols-3 gap-1 max-h-40 overflow-y-auto pr-1">
                      {Array.from({length:12}).map((_,i)=> (
                        <button
                          key={`m-${i}`}
                          className={`px-2 py-1 rounded text-xs hover:bg-gray-100 ${i===currentMonth.getMonth() ? 'bg-purple-600 text-white' : 'text-gray-700'}`}
                          onClick={() => setCurrentMonth(d => new Date(d.getFullYear(), i, 1))}
                        >
                          {new Date(2000,i,1).toLocaleString(undefined,{month:'short'})}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Years */}
                  <div>
                    <div className="text-xs font-medium text-gray-500 mb-2">Year</div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {(() => {
                        const cy = currentMonth.getFullYear();
                        const years:number[] = [];
                        for (let y = cy - 5; y <= cy + 5; y++) years.push(y);
                        return years.map(y => (
                          <button
                            key={`y-${y}`}
                            className={`w-full text-left px-2 py-1 rounded text-xs hover:bg-gray-100 ${y===cy ? 'bg-purple-50 text-purple-700' : 'text-gray-700'}`}
                            onClick={() => setCurrentMonth(d => new Date(y, d.getMonth(), 1))}
                          >
                            {y}
                          </button>
                        ));
                      })()}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    className="px-3 py-1.5 text-xs rounded bg-purple-600 text-white hover:bg-purple-700"
                    onClick={() => setShowMonthYearPicker(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-gray-500">
            {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d}>{d}</div>)}
            {(() => {
              const firstDayIdx = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay();
              const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
              const prevMonthDays = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 0).getDate();
              const cells: React.ReactNode[] = [];
              // Leading from previous month
              for (let i = firstDayIdx - 1; i >= 0; i--) {
                const day = prevMonthDays - i;
                cells.push(<div key={`p-${i}`} className="py-2 rounded text-gray-300">{day}</div>);
              }
              // Current month
              for (let d = 1; d <= daysInMonth; d++) {
                const cellDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), d);
                const isToday = (() => { const t=new Date(); return t.getFullYear()===cellDate.getFullYear() && t.getMonth()===cellDate.getMonth() && t.getDate()===cellDate.getDate(); })();
                const isSelected = selectedDate && selectedDate.getFullYear()===cellDate.getFullYear() && selectedDate.getMonth()===cellDate.getMonth() && selectedDate.getDate()===cellDate.getDate();
                const hasAppt = appointments.some(a => { const ad=new Date(a.time); return ad.getFullYear()===cellDate.getFullYear() && ad.getMonth()===cellDate.getMonth() && ad.getDate()===cellDate.getDate(); });
                cells.push(
                  <button
                    key={`c-${d}`}
                    onClick={() => setSelectedDate(cellDate)}
                    className={`py-2 rounded transition-colors ${isSelected ? 'bg-[rgba(73,28,124,0.88)] text-white' : isToday ? 'bg-purple-50 text-purple-800' : 'hover:bg-gray-100'} ${hasAppt && !isSelected ? 'ring-2 ring-offset-1 ring-[#491C7C]' : ''}`}
                  >
                    {d}
                  </button>
                );
              }
              // Do not render trailing next-month fillers; keep only actual days
              return cells;
            })()}
          </div>
        </div>

        {/* Appointments List */}
        <div className="space-y-2">
          <div className="text-sm font-semibold text-gray-700">Appointments</div>
          {loading ? (
            <div className="bg-white rounded-xl border border-gray-200 p-4 text-sm text-gray-500">Loading...</div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-600">Failed: {error}</div>
          ) : appointmentsForSelectedDate.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-4 text-sm text-gray-500">No appointments</div>
          ) : (
            appointmentsForSelectedDate.map(appt => (
              <div key={appt.id} className={`bg-white rounded-xl border p-3 flex items-center justify-between ${selectedAppointment?.id===appt.id ? 'border-[#491C7C]' : 'border-gray-200'}`}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-gray-100 flex items-center justify-center">
                    {appt.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={appt.avatar} alt={appt.doctorName} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-gray-200" />
                    )}
                  </div>
                  <div>
                    <button onClick={() => {
                      setSelectedAppointment(appt);
                      setShowAccessibilityList(false); // Hide accessibility list when selecting different doctor
                    }} className="text-sm font-semibold text-gray-900 hover:text-[rgba(73,28,124,0.88)]">
                      {appt.doctorName}
                    </button>
                    <div className="text-[11px] text-gray-500">{appt.specialty}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-700 ml-2 shrink-0">
                  <Image src={clockIcon} alt="Time" className="w-4 h-4 inline-block align-middle" />
                  <span className="tabular-nums leading-none">{formatTime(appt.time)}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* HotDoc Doctor Search */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-gray-700">Find Doctor</div>
            <div className="flex items-center gap-1 text-xs text-gray-500">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Powered by HotDoc
            </div>
          </div>
          
          {/* Search Form */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm space-y-4">
            {/* Specialization Dropdown */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Specialization</label>
              <select 
                value={searchSpecialization}
                onChange={(e) => setSearchSpecialization(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-black"
              >
                <option value="">Select specialization...</option>
                <option value="General Practitioner">General Practitioner</option>
                <option value="GP Telehealth On Demand">GP Telehealth On Demand</option>
                <option value="Physiotherapist">Physiotherapist</option>
                <option value="Dentist">Dentist</option>
                <option value="Psychologist">Psychologist</option>
                <option value="Optometrist">Optometrist</option>
                <option value="Chiropractor">Chiropractor</option>
                <option value="Podiatrist">Podiatrist</option>
              </select>
            </div>

            {/* Postcode Input */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Postcode</label>
              <input
                type="text"
                value={searchPostcode}
                onChange={(e) => setSearchPostcode(e.target.value)}
                placeholder="Enter postcode (e.g., 3000)"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-black"
              />
            </div>

            {/* Search Button */}
            <button
              onClick={() => handleHotDocSearch(false)}
              disabled={searchingDoctors || !searchSpecialization || !searchPostcode}
              className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white py-3 px-4 rounded-lg font-medium transition-colors duration-200 flex items-center justify-center gap-2"
            >
              {searchingDoctors ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Searching...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  Search Doctors
                </>
              )}
            </button>
          </div>

          {/* Search Results */}
          {searchResults.length > 0 && (
            <div className="space-y-3 relative">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-gray-700">
                  Found {searchResults.length} doctor{searchResults.length !== 1 ? 's' : ''}
                  <span className="text-xs text-gray-500 ml-2">(tomorrow priority, then by earliest appointment)</span>
                </div>
                <div className="flex items-center gap-2">
                  {/* Cache Status */}
                  <div className={`flex items-center gap-1 text-xs ${
                    isDataCached ? 'text-blue-600' : 'text-green-600'
                  }`}>
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    {isDataCached ? 'Cached' : 'Fresh'}
                  </div>
                  
                  {/* Refresh Button */}
                  <button
                    onClick={handleRefreshData}
                    disabled={refreshing || searchingDoctors}
                    className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-700 disabled:text-gray-400 disabled:cursor-not-allowed px-2 py-1 rounded hover:bg-purple-50 transition-colors"
                  >
                    {refreshing ? (
                      <>
                        <div className="animate-spin rounded-full h-3 w-3 border-b border-purple-600"></div>
                        Refreshing...
                      </>
                    ) : (
                      <>
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                        Refresh
                      </>
                    )}
                  </button>
                </div>
              </div>
              
              {/* Summary Stats */}
              <div className={`border rounded-lg p-3 ${
                isDataCached 
                  ? 'bg-blue-50 border-blue-200' 
                  : 'bg-green-50 border-green-200'
              }`}>
                <div className="flex items-center justify-between text-sm">
                  <div className={`${
                    isDataCached ? 'text-blue-800' : 'text-green-800'
                  }`}>
                    <span className="font-medium">
                      {isDataCached ? 'Cached Data:' : 'Scraping Complete:'}
                    </span> 
                    {isDataCached ? 'Loaded from database' : 'All +more buttons clicked'}
                  </div>
                  <div className={`font-medium ${
                    isDataCached ? 'text-blue-700' : 'text-green-700'
                  }`}>
                    {searchResults.reduce((sum, doctor) => sum + (doctor.total_availability || 0), 0)} total slots
                  </div>
                </div>
                {lastScraped && (
                  <div className={`text-xs mt-1 ${
                    isDataCached ? 'text-blue-600' : 'text-green-600'
                  }`}>
                    Last updated: {lastScraped.toLocaleString()}
                  </div>
                )}
              </div>
              
              <div className="space-y-3 max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
                {sortDoctorsByFirstAppointment(searchResults).map((doctor, index) => {
                  const doctorId = `${doctor.name}-${index}`;
                  const isExpanded = expandedCardId === doctorId;
                  
                  return (
                    <div key={index} className={`bg-white rounded-xl border border-gray-200 shadow-sm relative transition-all duration-300 ${
                      isExpanded ? 'border-purple-300 shadow-lg' : 'hover:shadow-md'
                    }`}>
                      {/* Cross icon on top right */}
                      <button
                        onClick={() => {
                          setSearchResults(prev => prev.filter((_, i) => i !== prev.findIndex(d => d.name === doctor.name)));
                        }}
                        className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors z-10"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                      
                      {/* Clickable card content */}
                      <div 
                        onClick={() => handleCardClick(doctorId)}
                        className="p-4 cursor-pointer"
                      >
                        <div className="flex items-start justify-between mb-3 pr-8">
                          <div className="flex-1">
                            <h3 className="font-semibold text-gray-900 text-sm">{doctor.name}</h3>
                            <p className="text-xs text-gray-600 mt-1">{doctor.specialization}</p>
                            <p className="text-xs text-gray-500 mt-1">{doctor.address}</p>
                            {doctor.distance && (
                              <p className="text-xs text-purple-600 mt-1">{doctor.distance}</p>
                            )}
                            {/* Earliest appointment date */}
                            {doctor.availability_by_date && Object.keys(doctor.availability_by_date).length > 0 && (
                              <div className="flex items-center gap-1 mt-1">
                                {(() => {
                                  const dates = Object.keys(doctor.availability_by_date);
                                  const today = new Date();
                                  const tomorrow = new Date(today);
                                  tomorrow.setDate(today.getDate() + 1);
                                  
                                  // Create multiple possible tomorrow date formats
                                  const tomorrowFormats = [
                                    tomorrow.toISOString().split('T')[0], // YYYY-MM-DD
                                    tomorrow.toLocaleDateString('en-GB'), // DD/MM/YYYY
                                    tomorrow.toLocaleDateString('en-US'), // MM/DD/YYYY
                                    tomorrow.toDateString(), // Day Month DD YYYY
                                  ];
                                  
                                  const hasTomorrow = dates.some(date => {
                                    // Check for "Tomorrow" text
                                    if (date.toLowerCase().includes('tomorrow')) return true;
                                    
                                    // Check for date matches
                                    return tomorrowFormats.some(format => {
                                      const dateObj = new Date(date);
                                      const formatObj = new Date(format);
                                      return !isNaN(dateObj.getTime()) && !isNaN(formatObj.getTime()) && 
                                             dateObj.toDateString() === formatObj.toDateString();
                                    });
                                  });
                                  
                                  return (
                                    <>
                                      <svg className={`w-3 h-3 ${hasTomorrow ? 'text-orange-600' : 'text-green-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                      </svg>
                                      <span className={`text-xs font-medium ${hasTomorrow ? 'text-orange-600' : 'text-green-600'}`}>
                                        {hasTomorrow ? 'Tomorrow Available!' : `Earliest: ${(() => {
                                          const validDates = dates.map(date => new Date(date)).filter(d => !isNaN(d.getTime()));
                                          if (validDates.length === 0) return 'N/A';
                                          const earliest = new Date(Math.min(...validDates.map(d => d.getTime())));
                                          return earliest.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
                                        })()}`}
                                      </span>
                                    </>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        </div>
                        {/* Show availability preview with clickable dates */}
                        {doctor.availability_by_date && Object.keys(doctor.availability_by_date).length > 0 && (
                          <div className="mt-3 pt-3 border-t border-gray-100">
                            <div className="flex items-center justify-between mb-2">
                              <div className="text-xs text-gray-600">Available Dates:</div>
                              <div className="text-xs text-green-600 font-medium">
                                {doctor.total_availability || 0} slots
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(() => {
                                const doctorKey = `${doctor.name}-${index}`;
                                const totalDates = Object.keys(doctor.availability_by_date).length;
                                const visibleCount = visibleDatesCount[doctorKey] || 3;
                                const datesToShow = Object.keys(doctor.availability_by_date).slice(0, visibleCount);
                                
                                return (
                                  <>
                                    {datesToShow.map((date, dateIndex) => {
                                      const timeArray = Array.isArray(doctor.availability_by_date[date]) 
                                        ? doctor.availability_by_date[date] 
                                        : (doctor.availability_by_date[date] as string).split(', ');
                                      
                                      const isDateExpanded = expandedDoctorId === `${doctor.name}-${date}`;
                                      
                                      return (
                                        <div key={dateIndex} className="relative date-expand-container">
                                           <button
                                             onClick={(e) => {
                                               e.stopPropagation(); // Prevent card expansion
                                               // Show times above when clicking date
                                               setExpandedDoctorId(`${doctor.name}-${date}`);
                                               setExpandedDate(date);
                                               setSelectedDoctor(doctor);
                                               setSelectedAppointmentDate(date);
                                               setSelectedTime("");
                                             }}
                                            onMouseEnter={() => setHoveredDate(date)}
                                            onMouseLeave={() => setHoveredDate(null)}
                                             className={`text-xs px-2 py-1 rounded transition-colors duration-200 ${
                                               isDateExpanded 
                                                 ? 'bg-purple-600 text-white shadow-md' 
                                                 : 'bg-gray-100 hover:bg-purple-100 text-gray-700 hover:text-purple-700'
                                             }`}
                                          >
                                            {date}
                                          </button>
                                          
                                         {/* Time Preview Tooltip */}
{hoveredDate === date && !isDateExpanded && (
  <div className={`absolute bottom-full mb-1 bg-white border border-gray-200 rounded-lg shadow-lg p-2 z-50 max-w-xs ${
    // Smart positioning: first 2 dates go left, last 2 dates go right, others center
    dateIndex < 2 ? 'left-0' : 
    dateIndex >= datesToShow.length - 2 ? 'right-0' : 
    'left-1/2 transform -translate-x-1/2'
  }`}
  style={{
    maxHeight: 'calc(100vh - 200px)',
    overflowY: 'auto'
  }}>
    <div className="text-xs font-medium text-gray-700 mb-1">Available times:</div>
    <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
      {timeArray.slice(0, 8).map((time: string, timeIndex: number) => (
        <span key={timeIndex} className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded whitespace-nowrap">
          {time}
        </span>
      ))}
      {timeArray.length > 8 && (
        <span className="text-xs text-gray-500">
          +{timeArray.length - 8} more
        </span>
      )}
    </div>
  </div>
)}

{/* Inline Dropdown Card - Shows when date is clicked */}
{isDateExpanded && (
  <div className={`absolute bottom-full mb-2 bg-white border border-gray-200 rounded-lg shadow-lg p-3 z-50 min-w-48 ${
    // Smart positioning: first 2 dates go left, last 2 dates go right, others center
    dateIndex < 2 ? 'left-0' : 
    dateIndex >= datesToShow.length - 2 ? 'right-0' : 
    'left-1/2 transform -translate-x-1/2'
  }`}
  style={{
    maxHeight: 'calc(100vh - 200px)',
    overflowY: 'auto',
    maxWidth: 'calc(100vw - 40px)'
  }}>
    <div className="text-xs font-medium text-gray-700 mb-2 sticky top-0 bg-white">Available times:</div>
    <div className="flex flex-wrap gap-1.5">
      {timeArray.map((time: string, timeIndex: number) => (
        <button
          key={timeIndex}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedTime(time);
            setSelectedDoctor(doctor);
            setSelectedAppointmentDate(date);
          }}
          className={`text-xs px-3 py-1.5 rounded-full transition-colors duration-200 font-medium ${
            selectedTime === time && selectedAppointmentDate === date
              ? 'bg-purple-600 text-white'
              : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
          }`}
        >
          {time}
        </button>
      ))}
    </div>
  </div>
)}
                        </div>
                                      );
                                    })}
                                    
                                    {/* Show more button */}
                                    {totalDates > visibleCount && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setVisibleDatesCount(prev => ({
                                            ...prev,
                                            [doctorKey]: totalDates
                                          }));
                                        }}
                                        className="text-xs text-purple-600 hover:text-purple-700 px-2 py-1 rounded hover:bg-purple-50 transition-colors"
                                      >
                                        +{totalDates - visibleCount} more
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                      </div>
                      
                      {/* Expanded content with location navigation */}
                      {isExpanded && (
                        <div className="px-4 pb-4 border-t border-gray-100 bg-gray-50 rounded-b-xl">
                          <div className="pt-3 space-y-3">
                            {/* Location details */}
                            <div className="flex items-start gap-2">
                              <svg className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                              </svg>
                              <div className="flex-1">
                                <div className="text-xs font-medium text-gray-700">Location</div>
                                <div className="text-xs text-gray-600 mt-1">{doctor.address}</div>
                                {doctor.distance && (
                                  <div className="text-xs text-purple-600 mt-1">{doctor.distance}</div>
                                )}
                              </div>
                            </div>
                            
                            {/* Navigation button */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation(); // Prevent card collapse
                                navigateToLocation(doctor.address, doctor.lat, doctor.lng);
                              }}
                              className="w-full bg-purple-600 hover:bg-purple-700 text-white py-2.5 px-4 rounded-lg text-sm font-medium transition-colors duration-200 flex items-center justify-center gap-2"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                              </svg>
                              Navigate to Location
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}



          {/* No Results Message */}
          {searchResults.length === 0 && !searchingDoctors && searchSpecialization && searchPostcode && (
            <div className="bg-gray-50 rounded-xl p-4 text-center">
              <div className="text-sm text-gray-600">
                No doctors found for {searchSpecialization} in {searchPostcode}
              </div>
              <div className="text-xs text-gray-500 mt-1">
                Try a different specialization or postcode
              </div>
            </div>
          )}
        </div>

        {/* Add Accessibility Card */}
        <div className="bg-white rounded-lg border border-gray-200 p-3 shadow-sm">
          <Link 
            href="/navigation/locations"
            className="flex items-center justify-center gap-2 text-sm text-[rgba(73,28,124,0.88)] hover:text-purple-700 font-medium transition-colors duration-200"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
            Add Accessibility for Clinic
          </Link>
        </div>

        {/* Route Map */}
        <div className="space-y-2">
          <div className="text-sm font-semibold text-gray-700">Route Map</div>
          <div className="h-48 rounded-xl overflow-hidden border border-gray-200">
            <div ref={mapRef} className="w-full h-full" />
          </div>
     
        </div>

        {/* Appointment Detail Card (selected or default) */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold text-gray-900">Appointment Details</div>
            {selectedAppointment && (
              <button 
                onClick={() => {
                  setShowAccessibilityList(!showAccessibilityList);
                  if (!showAccessibilityList) {
                    fetchSavedLocations(selectedAppointment.doctorName);
                  }
                }}
                className="text-xs text-purple-600 hover:text-purple-700 font-medium"
              >
                {showAccessibilityList ? 'Hide' : 'Show'} Accessibility
              </button>
            )}
          </div>
          {selectedAppointment ? (
            <div>
              <div className="text-sm font-medium text-gray-900">{selectedAppointment.doctorName}</div>
              <div className="text-xs text-gray-600">{selectedAppointment.location.address}</div>
              <div className="mt-2 flex items-center gap-6 text-xs text-gray-700">
                <div className="flex items-center gap-2">
                  <Image src={clockIcon} alt="Time" className="w-4 h-4 inline-block align-middle" />
                  <span className="tabular-nums leading-none">{formatTime(selectedAppointment.time)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Image src={TimePin} alt="Time" className="w-4 h-4" />
                  25 Min
                </div>
              </div>
              
              {/* Accessibility List */}
              {showAccessibilityList && (
                <div className="mt-4 p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-semibold text-gray-700">Saved Locations</div>
                    <Link 
                      href={`/navigation/locations?doctor=${encodeURIComponent(selectedAppointment.doctorName)}`}
                      className="text-xs text-purple-600 hover:text-purple-700 font-medium flex items-center gap-1"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                      </svg>
                      Add Location
                    </Link>
                  </div>
                  {loadingLocations ? (
                    <div className="text-xs text-gray-500">Loading locations...</div>
                  ) : savedLocations.length === 0 ? (
                    <div className="space-y-2">
                      <div className="text-xs text-gray-500">No saved locations found</div>
                      <Link 
                        href={`/navigation/locations?doctor=${encodeURIComponent(selectedAppointment.doctorName)}`}
                        className="inline-block text-xs text-purple-600 hover:text-purple-700 font-medium"
                      >
                        Add your first accessibility location →
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {Object.entries(
                        savedLocations.reduce((acc, loc) => {
                          if (!acc[loc.category]) acc[loc.category] = [];
                          acc[loc.category].push(loc);
                          return acc;
                        }, {} as Record<string, SavedLocation[]>)
                      ).map(([category, locations]) => (
                        <div key={category}>
                          <div className="text-xs font-medium text-gray-600 mb-1">{category}</div>
                          <div className="space-y-1">
                            {locations.map((location) => (
                              <button
                                key={location._id}
                                onClick={() => showLocationOnMap(location)}
                                className="block w-full text-left text-xs text-gray-700 hover:text-purple-600 hover:bg-white p-2 rounded border border-gray-200 hover:border-purple-300 transition-colors"
                              >
                                <div className="font-medium">{location.label}</div>
                                <div className="text-gray-500">{location.lat.toFixed(4)}, {location.lng.toFixed(4)}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              
              <button onClick={startNavigation} className="mt-4 w-full bg-[#491C7C] hover:bg-purple-700 text-white py-3 rounded-xl text-sm font-medium transition-colors">
                Start Navigation
              </button>
            </div>
          ) : (
            <div className="text-sm text-gray-600">No appointment selected</div>
          )}
        </div>
      </div>

      {/* Removed legacy FAB to prevent overlap with global ChatBot button */}
    </div>
  );
}


