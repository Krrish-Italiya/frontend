"use client";

import React from "react";

interface Doctor {
  name: string;
  specialization: string;
  address: string;
  distance?: string;
  availability_by_date?: Record<string, string[]>;
  total_availability?: number;
}

interface DoctorCardProps {
  doctor: Doctor;
  onClick: (doctor: Doctor) => void;
}

export default function DoctorCard({ doctor, onClick }: DoctorCardProps) {
  // Get next available appointment
  const getNextAvailableSlot = () => {
    if (!doctor.availability_by_date) return null;
    
    try {
      const today = new Date();
      const dates = Object.keys(doctor.availability_by_date).sort();
      
      for (const date of dates) {
        const appointmentDate = new Date(date);
        if (appointmentDate >= today) {
          const slots = doctor.availability_by_date[date];
          if (slots && slots.length > 0) {
            return {
              date: appointmentDate.toLocaleDateString('en-AU', { 
                weekday: 'short', 
                month: 'short', 
                day: 'numeric' 
              }),
              time: slots[0]
            };
          }
        }
      }
    } catch (error) {
      console.error('Error parsing appointment dates:', error);
    }
    return null;
  };

  const handleClick = () => {
    try {
      onClick(doctor);
    } catch (error) {
      console.error('Error handling doctor card click:', error);
    }
  };

  const nextSlot = getNextAvailableSlot();
  const totalSlots = doctor.total_availability || 0;

  return (
    <div 
      onClick={handleClick}
      className="bg-slate-800 border border-slate-600 rounded-xl p-3 md:p-4 cursor-pointer hover:shadow-lg hover:border-blue-400 hover:bg-slate-750 transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] mb-2 md:mb-3"
    >
      {/* Doctor Header */}
      <div className="flex items-start justify-between mb-2 md:mb-3">
        <div className="flex items-center space-x-2 md:space-x-3 flex-1 min-w-0">
          {/* Doctor Avatar */}
          <div className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-semibold text-xs md:text-sm flex-shrink-0">
            {doctor.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
          </div>
          
          {/* Doctor Info */}
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-slate-100 text-sm md:text-base truncate">{doctor.name}</h3>
            <p className="text-xs md:text-sm text-slate-300 truncate">{doctor.specialization}</p>
            {doctor.distance && (
              <p className="text-xs text-blue-400 mt-0.5 md:mt-1">{doctor.distance}</p>
            )}
          </div>
        </div>
        
        {/* Availability Badge */}
        {totalSlots > 0 && (
          <div className="bg-green-900/30 text-green-400 px-2 py-1 rounded-full text-xs font-medium border border-green-700 flex-shrink-0 ml-2">
            <span className="hidden sm:inline">{totalSlots} slots</span>
            <span className="sm:hidden">{totalSlots}</span>
          </div>
        )}
      </div>

      {/* Address */}
      <div className="mb-2 md:mb-3">
        <div className="flex items-start space-x-1 text-xs md:text-sm text-slate-400">
          <svg className="w-3 h-3 md:w-4 md:h-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span className="flex-1 leading-tight">{doctor.address}</span>
        </div>
      </div>

      {/* Next Available Appointment */}
      {nextSlot && (
        <div className="bg-blue-900/30 border border-blue-700 rounded-lg p-2 mb-2 md:mb-3">
          <div className="text-xs md:text-sm font-medium text-blue-300 mb-1">Next Available</div>
          <div className="text-xs md:text-sm text-blue-400">
            {nextSlot.date} at {nextSlot.time}
          </div>
        </div>
      )}

      {/* Action Button */}
      <div className="flex items-center justify-between pt-1">
        <div className="text-xs text-slate-500 hidden sm:block">
          Click to book appointment
        </div>
        <div className="flex items-center space-x-1 text-blue-400 sm:ml-auto">
          <span className="text-xs md:text-sm font-medium">Book Now</span>
          <svg className="w-3 h-3 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </div>
    </div>
  );
}
