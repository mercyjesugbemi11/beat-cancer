import { supabase } from '../lib/supabase';
import { UserProfile } from '../types';

export const databaseService = {
  async getUserProfile(userId: string) {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async createUserProfile(userId: string, profile: Omit<UserProfile, 'id'>) {
    const { data, error } = await supabase
      .from('user_profiles')
      .insert({
        id: userId,
        ...profile,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateUserProfile(userId: string, profile: Partial<UserProfile>) {
    const { data, error } = await supabase
      .from('user_profiles')
      .update({
        ...profile,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getMedicalRecords(userId: string) {
    const { data, error } = await supabase
      .from('medical_records')
      .select('*')
      .eq('user_id', userId)
      .order('upload_date', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  // Fetch a single medical record by id
  async getMedicalRecord(recordId: string) {
    const { data, error } = await supabase
      .from('medical_records')
      .select('*')
      .eq('id', recordId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async createMedicalRecord(userId: string, record: {
    name: string;
    file_type: string;
    category: string;
    file_url?: string;
  }) {
    const { data, error } = await supabase
      .from('medical_records')
      .insert({
        user_id: userId,
        ...record,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Upload a medical record file to Supabase Storage and return a public URL.
   * Expects a bucket named `medical-records` to exist in your Supabase project.
   */
  async uploadMedicalRecord(file: File, userId: string) {
    try {
      const bucket = 'medical-records';
      const fileName = `${userId}/${Date.now()}_${file.name}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(fileName, file, { upsert: false });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(fileName);
      return urlData.publicUrl;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('uploadMedicalRecord error:', err);
      throw err;
    }
  },

  async updateMedicalRecord(recordId: string, updates: {
    analyzed?: boolean;
    analysis_data?: Record<string, unknown> | null;
    category?: string;
  }) {
    const { data, error } = await supabase
      .from('medical_records')
      .update(updates)
      .eq('id', recordId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteMedicalRecord(recordId: string) {
    const { error } = await supabase
      .from('medical_records')
      .delete()
      .eq('id', recordId);

    if (error) throw error;
  },

  async getCarePlanTasks(userId: string) {
    const { data, error } = await supabase
      .from('care_plan_tasks')
      .select('*')
      .eq('user_id', userId)
      .order('order_index', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  // Return recent tasks (most recently created)
  async getRecentTasks(userId: string, limit = 10) {
    const { data, error } = await supabase
      .from('care_plan_tasks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  },

  async createCarePlanTask(userId: string, task: {
    title: string;
    description: string;
    category: string;
    status: string;
    priority?: string;
    date?: string;
    time?: string;
    location?: string;
    notificationsEnabled?: boolean;
    reminder?: string;
  }) {
    // Map camelCase client fields to snake_case DB columns
    const dbTask: any = { ...task };
    if (typeof (task as any).notificationsEnabled !== 'undefined') {
      dbTask.notifications_enabled = (task as any).notificationsEnabled;
      delete dbTask.notificationsEnabled;
    }

    // 'reminder' is already lower-case; keep it as-is

    const { data, error } = await supabase
      .from('care_plan_tasks')
      .insert({
        user_id: userId,
        ...dbTask,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateCarePlanTask(taskId: string, updates: {
    title?: string;
    description?: string;
    category?: string;
    status?: string;
    date?: string;
    time?: string;
    location?: string;
    order_index?: number;
    priority?: string;
    notificationsEnabled?: boolean;
    reminder?: string;
  }) {
    // Map camelCase updates to DB columns
    const dbUpdates: any = { ...updates };
    if (typeof (updates as any).notificationsEnabled !== 'undefined') {
      dbUpdates.notifications_enabled = (updates as any).notificationsEnabled;
      delete dbUpdates.notificationsEnabled;
    }

    const { data, error } = await supabase
      .from('care_plan_tasks')
      .update({
        ...dbUpdates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', taskId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteCarePlanTask(taskId: string) {
    const { error } = await supabase
      .from('care_plan_tasks')
      .delete()
      .eq('id', taskId);

    if (error) throw error;
  },

  async getAppointments(userId: string) {
    const { data, error } = await supabase
      .from('appointments')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  // Return upcoming appointments (next N)
  async getUpcomingAppointments(userId: string, limit = 5) {
    const today = new Date().toISOString().split('T')[0];
    const { data, error } = await supabase
      .from('appointments')
      .select('*')
      .eq('user_id', userId)
      .gte('date', today)
      .order('date', { ascending: true })
      .limit(limit);

    if (error) throw error;
    return data || [];
  },

  async createAppointment(userId: string, appointment: {
    title: string;
    type: string;
    date: string;
    time: string;
    location?: string;
    notes?: string;
  }) {
    const { data, error } = await supabase
      .from('appointments')
      .insert({
        user_id: userId,
        ...appointment,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateAppointment(appointmentId: string, updates: {
    title?: string;
    type?: string;
    date?: string;
    time?: string;
    location?: string;
    notes?: string;
  }) {
    const { data, error } = await supabase
      .from('appointments')
      .update(updates)
      .eq('id', appointmentId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteAppointment(appointmentId: string) {
    const { error } = await supabase
      .from('appointments')
      .delete()
      .eq('id', appointmentId);

    if (error) throw error;
  },

  async getMedications(userId: string) {
    const { data, error } = await supabase
      .from('medications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  // Store AI analysis record
  async storeAIAnalysis(payload: {
    medical_record_id: string;
    user_id: string;
    analysis_type: string;
    findings?: Record<string, unknown> | null;
    confidence_score?: number | null;
    recommendations?: Record<string, unknown>[] | null;
  }) {
    const { data, error } = await supabase
      .from('ai_analyses')
      .insert({
        medical_record_id: payload.medical_record_id,
        user_id: payload.user_id,
        analysis_type: payload.analysis_type,
        findings: payload.findings,
        confidence_score: payload.confidence_score,
        recommendations: payload.recommendations,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async createMedication(userId: string, medication: {
    name: string;
    dosage: string;
    frequency: string;
    active?: boolean;
    start_date?: string;
    end_date?: string;
    notes?: string;
  }) {
    const { data, error } = await supabase
      .from('medications')
      .insert({
        user_id: userId,
        ...medication,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateMedication(medicationId: string, updates: {
    name?: string;
    dosage?: string;
    frequency?: string;
    active?: boolean;
    start_date?: string;
    end_date?: string;
    notes?: string;
  }) {
    const { data, error } = await supabase
      .from('medications')
      .update(updates)
      .eq('id', medicationId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteMedication(medicationId: string) {
    const { error } = await supabase
      .from('medications')
      .delete()
      .eq('id', medicationId);

    if (error) throw error;
  },

  // Symptom Logs
  async createSymptomLog(userId: string, symptomData: any) {
    const { data, error } = await supabase
      .from('symptom_logs')
      .insert([{ ...symptomData, user_id: userId }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getSymptomLogs(userId: string, days?: number) {
    let query: any = supabase
      .from('symptom_logs')
      .select('*')
      .eq('user_id', userId)
      .order('logged_at', { ascending: false });

    if (days) {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - days);
      query = query.gte('logged_at', cutoffDate.toISOString());
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  // Lab Results
  async createLabResult(userId: string, labData: any) {
    const { data, error } = await supabase
      .from('lab_results')
      .insert([{ ...labData, user_id: userId }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getLabResults(userId: string) {
    const { data, error } = await supabase
      .from('lab_results')
      .select('*')
      .eq('user_id', userId)
      .order('result_date', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  // AI Analyses — listing helper (storeAIAnalysis already exists above)
  async getAIAnalyses(userId: string) {
    const { data, error } = await supabase
      .from('ai_analyses')
      .select(`
        *,
        medical_records (name, category, upload_date)
      `)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  // Treatment Protocols
  async createTreatmentProtocol(userId: string, protocolData: any) {
    const { data, error } = await supabase
      .from('treatment_protocols')
      .insert([{ ...protocolData, user_id: userId }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getTreatmentProtocols(userId: string) {
    const { data, error } = await supabase
      .from('treatment_protocols')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  // --- Task reminders CRUD & queries ---
  async createTaskReminder(taskId: string, reminderTime: string) {
    const { data, error } = await supabase
      .from('task_reminders')
      .insert({ task_id: taskId, reminder_time: reminderTime })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getRemindersForTask(taskId: string) {
    const { data, error } = await supabase
      .from('task_reminders')
      .select('*')
      .eq('task_id', taskId)
      .order('reminder_time', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  async getPendingReminders(limit = 100, before?: string) {
    let query = supabase
      .from('task_reminders')
      .select('*')
      .eq('sent', false)
      .order('reminder_time', { ascending: true })
      .limit(limit);

    if (before) {
      query = (query as any).lt('reminder_time', before);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async markReminderSent(reminderId: string) {
    const { data, error } = await supabase
      .from('task_reminders')
      .update({ sent: true })
      .eq('id', reminderId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Sync scheduled appointments into care plan tasks.
   * For each appointment, if there's no task with the same title and date, create one.
   * Returns the number of tasks created.
   */
  async syncAppointmentsToTasks(userId: string) {
    try {
      const appointments = await this.getAppointments(userId);
      const existingTasks = await this.getCarePlanTasks(userId);
      let created = 0;

      for (const apt of appointments) {
        const exists = existingTasks.some((t: any) => t.title === apt.title && String(t.date) === String(apt.date));
        if (!exists) {
          const { data, error } = await supabase
            .from('care_plan_tasks')
            .insert({
              user_id: userId,
              title: apt.title,
              description: `Scheduled appointment: ${apt.notes ?? 'No additional details'}`,
              category: 'treatment',
              status: 'upcoming',
              date: apt.date,
              time: apt.time,
              location: apt.location,
            })
            .select()
            .single();

          if (error) {
            // surface error but continue
            // eslint-disable-next-line no-console
            console.error('Error creating task from appointment:', error);
          } else {
            created += 1;
            // keep existingTasks in sync so duplicates aren't created in the same run
            existingTasks.push(data);
          }
        }
      }

      return created;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('syncAppointmentsToTasks error:', err);
      throw err;
    }
  },
};
