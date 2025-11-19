import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { databaseService } from '../services/database';
import { Calendar, Pill, TrendingUp, AlertCircle, Activity, Clock } from 'lucide-react';

interface Appointment {
  id?: string;
  title: string;
  date: string;
  time?: string;
  type?: string;
  location?: string;
}

interface Medication {
  id?: string;
  name: string;
  dosage?: string;
  frequency?: string;
  active?: boolean;
}

const Dashboard: React.FC = () => {
  const { userProfile, user } = useApp();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [medications, setMedications] = useState<Medication[]>([])

  useEffect(() => {
    if (user && user.id) {
      loadDashboardData(user.id);
    }
  }, [user]);

  const loadDashboardData = async (userId: string) => {
    try {
      const [appointmentsData, medicationsData] = await Promise.all([
        databaseService.getAppointments(userId),
        databaseService.getMedications(userId),
      ]);
      setAppointments(appointmentsData.slice(0, 3));
      setMedications(medicationsData);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    }
  };

  const upcomingEvents = appointments.map((apt, idx) => ({
    id: idx + 1,
    title: apt.title,
    date: new Date(apt.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    time: apt.time,
    type: apt.type,
    location: apt.location || 'TBD',
  }));

  const upcomingRef = useRef<HTMLDivElement | null>(null);
  const medicationsRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<typeof upcomingEvents[0] | null>(null);

  const aiInsights = [
    {
      title: 'Treatment Progress',
      message: 'Your recent lab results show positive response to current treatment protocol.',
      type: 'success',
    },
    {
      title: 'Upcoming Screening',
      message: 'Based on NCCN guidelines, a follow-up CT scan is recommended within 2 weeks.',
      type: 'info',
    },
    {
      title: 'Symptom Tracking',
      message: 'Consider logging your daily symptoms to help identify patterns.',
      type: 'reminder',
    },
  ];

  const getDaysFromDiagnosis = () => {
    if (!userProfile?.diagnosis_date) return 0;
    const diagnosis = new Date(userProfile.diagnosis_date);
    const today = new Date();
    const diffTime = Math.abs(today.getTime() - diagnosis.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-800">
          Welcome back, {userProfile?.first_name ? `${userProfile.first_name}${userProfile.last_name ? ' ' + userProfile.last_name : ''}` : (userProfile?.gender === 'Male' ? 'Sir' : userProfile?.gender === 'Female' ? 'Ma\'am' : 'Friend')}
        </h1>
        <p className="text-gray-600 mt-1">Here's your personalized care overview for today</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div
          role="button"
          tabIndex={0}
          onClick={() => upcomingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          onKeyDown={(e) => e.key === 'Enter' && upcomingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-6 text-white shadow-lg cursor-pointer"
        >
          <div className="flex items-center justify-between mb-4">
            <Calendar className="w-8 h-8" />
            <span className="text-blue-100 text-sm">Upcoming</span>
          </div>
          <div className="text-3xl font-bold mb-1">{upcomingEvents.length}</div>
          <div className="text-blue-100">Scheduled Events</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => medicationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          onKeyDown={(e) => e.key === 'Enter' && medicationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg cursor-pointer"
        >
          <div className="flex items-center justify-between mb-4">
            <Pill className="w-8 h-8" />
            <span className="text-green-100 text-sm">Active</span>
          </div>
          <div className="text-3xl font-bold mb-1">
            {medications.filter((m) => m.active).length || 0}
          </div>
          <div className="text-green-100">Active Medications</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => timelineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          onKeyDown={(e) => e.key === 'Enter' && timelineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl p-6 text-white shadow-lg cursor-pointer"
        >
          <div className="flex items-center justify-between mb-4">
            <TrendingUp className="w-8 h-8" />
            <span className="text-purple-100 text-sm">Journey</span>
          </div>
          <div className="text-3xl font-bold mb-1">{getDaysFromDiagnosis()}</div>
          <div className="text-purple-100">Days Since Diagnosis</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-800">Upcoming Events</h2>
              <button className="text-blue-600 hover:text-blue-700 text-sm font-medium">
                View All
              </button>
            </div>
            <div className="space-y-4">
              {upcomingEvents.length === 0 ? (
                <p className="text-gray-500 text-center py-4">No upcoming events scheduled</p>
              ) : (
                upcomingEvents.map((event) => (
                  <div
                    key={event.id}
                    className="flex items-start p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                  >
                    <div
                      className={`w-12 h-12 rounded-lg flex items-center justify-center mr-4 ${
                        event.type === 'treatment'
                          ? 'bg-blue-100 text-blue-600'
                          : event.type === 'lab'
                          ? 'bg-green-100 text-green-600'
                          : 'bg-purple-100 text-purple-600'
                      }`}
                    >
                      {event.type === 'treatment' && <Activity className="w-6 h-6" />}
                      {event.type === 'lab' && <TrendingUp className="w-6 h-6" />}
                      {event.type === 'appointment' && <Calendar className="w-6 h-6" />}
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold text-gray-800 mb-1">{event.title}</h3>
                      <p className="text-sm text-gray-600 flex items-center mb-1">
                        <Calendar className="w-4 h-4 mr-2" />
                        {event.date} at {event.time}
                      </p>
                      <p className="text-sm text-gray-500">{event.location}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-800">Treatment Timeline</h2>
            </div>
            <div className="relative">
              <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-gray-200"></div>
              <div className="space-y-6">
                <div className="relative flex items-start">
                  <div className="absolute left-0 w-8 h-8 bg-green-500 rounded-full flex items-center justify-center">
                    <div className="w-3 h-3 bg-white rounded-full"></div>
                  </div>
                  <div className="ml-0 sm:ml-12">
                    <p className="text-sm text-gray-500">Today</p>
                    <h3 className="font-semibold text-gray-800">Chemotherapy Cycle 3</h3>
                    <p className="text-sm text-gray-600">Successfully completed 2 cycles</p>
                  </div>
                </div>
                <div className="relative flex items-start">
                  <div className="absolute left-0 w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center">
                    <Clock className="w-4 h-4 text-white" />
                  </div>
                  <div className="ml-0 sm:ml-12">
                    <p className="text-sm text-gray-500">Next 2 weeks</p>
                    <h3 className="font-semibold text-gray-800">Follow-up Scans</h3>
                    <p className="text-sm text-gray-600">Monitoring treatment response</p>
                  </div>
                </div>
                <div className="relative flex items-start">
                  <div className="absolute left-0 w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center">
                    <div className="w-3 h-3 bg-white rounded-full"></div>
                  </div>
                  <div className="ml-0 sm:ml-12">
                    <p className="text-sm text-gray-500">Future</p>
                    <h3 className="font-semibold text-gray-800">Survivorship Planning</h3>
                    <p className="text-sm text-gray-600">Post-treatment care coordination</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card">
            <h2 className="text-xl font-bold text-gray-800 mb-6">AI Insights</h2>
            <div className="space-y-4">
              {aiInsights.map((insight, index) => (
                <div
                  key={index}
                  className={`p-4 rounded-lg border-l-4 ${
                    insight.type === 'success'
                      ? 'bg-green-50 border-green-500'
                      : insight.type === 'info'
                      ? 'bg-blue-50 border-blue-500'
                      : 'bg-yellow-50 border-yellow-500'
                  }`}
                >
                  <div className="flex items-start">
                    <AlertCircle
                      className={`w-5 h-5 mr-3 mt-0.5 ${
                        insight.type === 'success'
                          ? 'text-green-600'
                          : insight.type === 'info'
                          ? 'text-blue-600'
                          : 'text-yellow-600'
                      }`}
                    />
                    <div>
                      <h3 className="font-semibold text-gray-800 mb-1">{insight.title}</h3>
                      <p className="text-sm text-gray-600">{insight.message}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 p-3 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-600">
                <strong>Disclaimer:</strong> AI-generated insights are for informational purposes only.
                Always consult your healthcare provider.
              </p>
            </div>
            {/* Gemini AI test removed from dashboard */}
          </div>

          <div className="bg-white rounded-xl shadow-md p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-6">Current Medications</h2>
            <div className="space-y-3">
              {medications.length === 0 ? (
                <p className="text-gray-500 text-center py-4">No medications recorded</p>
              ) : (
                medications.map((med, index) => (
                <div
                  key={index}
                  className={`p-3 rounded-lg ${
                    med.active ? 'bg-blue-50 border border-blue-200' : 'bg-gray-50 border border-gray-200'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-gray-800">{med.name}</h3>
                      <p className="text-sm text-gray-600">{med.dosage}</p>
                      <p className="text-xs text-gray-500 mt-1">{med.frequency}</p>
                    </div>
                    {med.active && (
                      <span className="text-xs bg-blue-600 text-white px-2 py-1 rounded-full">
                        Active
                      </span>
                    )}
                  </div>
                </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
      {selectedEvent && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedEvent(null)}
        >
          <div className="card modal-card max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-xl font-bold text-gray-800">{selectedEvent.title}</h2>
                <p className="text-sm text-gray-600">{selectedEvent.date} {selectedEvent.time ? `• ${selectedEvent.time}` : ''}</p>
              </div>
              <button onClick={() => setSelectedEvent(null)} className="text-gray-400 hover:text-gray-600">×</button>
            </div>
            <div>
              <p className="text-sm text-gray-700 mb-2">Type: <strong className="capitalize">{selectedEvent.type || 'appointment'}</strong></p>
              <p className="text-sm text-gray-700">Location: {selectedEvent.location}</p>
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => setSelectedEvent(null)} className="px-4 py-2 btn-primary">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
