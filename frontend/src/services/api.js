// Central API Client connecting Frontend to NestJS Backend
import { getOfflineStudentQuizzes, submitOfflineStudentQuiz } from './studentQuizStore.js';

const rawBase =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) ||
  (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
    ? 'https://apna-campus-12lt.onrender.com/api'
    : 'http://localhost:4000/api');

export const API_BASE_URL = rawBase.replace(/\/+$/, '');

function getAuthHeader() {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('collegeflow_token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(endpoint, options = {}) {
  if (!API_BASE_URL) {
    throw new Error(
      'Backend API URL is not configured. Set VITE_API_URL to the deployed backend URL ending in /api.',
    );
  }

  // Normalize path to prevent duplicate /api prefixes e.g. /api/api
  let cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (API_BASE_URL.endsWith('/api') && cleanEndpoint.startsWith('/api/')) {
    cleanEndpoint = cleanEndpoint.replace(/^\/api/, '');
  }
  const url = `${API_BASE_URL}${cleanEndpoint}`;

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...getAuthHeader(),
    ...options.headers,
  };

  const controller = new AbortController();
  const timeoutMs = options.timeout || (isFormData ? 20000 : 12000);
  const timeoutId = setTimeout(() => {
    try {
      controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
    } catch {
      controller.abort();
    }
  }, timeoutMs);

  try {
    const response = await fetch(url, { ...options, headers, signal: options.signal || controller.signal });
    clearTimeout(timeoutId);

    // Parse response
    let data;
    const contentType = (response.headers && typeof response.headers.get === 'function' ? response.headers.get('content-type') : '') || '';
    if (contentType.includes('application/json') || (!contentType && typeof response.json === 'function')) {
      data = await response.json();
    } else {
      const text = typeof response.text === 'function' ? await response.text() : '';
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }

    if (!response.ok) {
      const errorMsg = data?.message || data?.error || `HTTP error ${response.status}: ${response.statusText}`;
      const err = new Error(Array.isArray(errorMsg) ? errorMsg.join(', ') : errorMsg);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError' || error.message?.includes('aborted') || error.message?.includes('abort')) {
      console.warn(`API call to ${cleanEndpoint} cancelled / aborted (offline fallback active).`);
      const timeoutErr = new Error(`Request cancelled`);
      timeoutErr.name = 'AbortError';
      timeoutErr.isTimeout = true;
      timeoutErr.isAborted = true;
      throw timeoutErr;
    } else {
      console.warn(`API call to ${cleanEndpoint} failed:`, error.message);
    }
    throw error;
  }
}

export const api = {
  // 1. Authentication
  login: async (identifier, password) => {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    if (res.success && res.accessToken) {
      localStorage.setItem('collegeflow_token', res.accessToken);
      localStorage.setItem('collegeflow_user', JSON.stringify(res.user));
    }
    return res;
  },

  getMe: () => request('/auth/me'),

  logout: () => {
    localStorage.removeItem('collegeflow_token');
    localStorage.removeItem('collegeflow_user');
    return request('/auth/logout', { method: 'POST' }).catch(() => ({}));
  },

  getUserPreferences: () => request('/auth/preferences'),
  updateUserPreferences: (prefs) =>
    request('/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    }),

  // 2. Students & Profile
  getStudents: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/students${query ? '?' + query : ''}`);
  },

  getProfile: () => request('/students/profile'),
  getStudentAttendance: () => request('/students/attendance'),

  getClassNotes: (filters = {}) => {
    const query = new URLSearchParams(filters).toString();
    return request(`/class-notes${query ? `?${query}` : ''}`);
  },

  uploadClassNotes: (payload) =>
    request('/class-notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPendingStudentNotes: () => request('/faculty/class-notes/pending'),

  reviewStudentNote: (id, status, remarks) =>
    request(`/faculty/class-notes/${encodeURIComponent(id)}/${status === 'VERIFIED' ? 'verify' : 'reject'}`, {
      method: 'POST',
      body: JSON.stringify({ remarks }),
    }),

  saveTransferPreference: (campus, city, confirmed = true) =>
    request('/students/transfer-preference', {
      method: 'POST',
      body: JSON.stringify({ campus, city, confirmed }),
    }),

  createStudent: (data) =>
    request('/students', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateStudent: (id, data) =>
    request(`/students/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteStudent: (id) =>
    request(`/students/${id}`, {
      method: 'DELETE',
    }),

  // 3. Marks & Continuous Assessment
  getStudentMarks: (rollNumber) =>
    request(`/marks/student${rollNumber ? `?rollNumber=${encodeURIComponent(rollNumber)}` : ''}`),

  getSectionMarks: (subjectCode, section = 'Section A') =>
    request(`/marks/section/${subjectCode}?section=${section}`),

  updateCellMark: (payload) =>
    request('/marks/cell', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getApprovalQueue: () => request('/marks/approval-queue'),

  submitMarksToHod: (payload) =>
    request('/marks/submit-to-hod', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveMarks: (id) =>
    request('/marks/hod/approve', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  rejectMarks: (id, rejectionReason) =>
    request('/marks/hod/reject', {
      method: 'POST',
      body: JSON.stringify({ id, rejectionReason }),
    }),

  unlockMarks: (id) =>
    request('/marks/hod/unlock', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),

  getMarkingScheme: () => request('/marks/scheme'),

  // 4. Academics
  getDepartments: () => request('/academics/departments'),
  getSemesters: () => request('/academics/semesters'),
  getSections: () => request('/academics/sections'),
  getSubjects: (dept, sem) => {
    const query = new URLSearchParams({ department: dept || '', semester: sem || '' }).toString();
    return request(`/academics/subjects?${query}`);
  },
  getTimetable: () => request('/academics/timetable'),
  getStudentAcademicDossier: (studentId) =>
    request(`/academics/student/dossier${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`),
  markNoteHelpful: (id) =>
    request(`/academics/notes/${id}/helpful`, { method: 'POST' }),
  submitNoteRequest: (data) =>
    request('/academics/notes/request', { method: 'POST', body: JSON.stringify(data) }),
  applySupplementary: (data) =>
    request('/academics/supplementary/apply', { method: 'POST', body: JSON.stringify(data) }),

  // 5. Fees & Accounts
  getFeeStatement: (rollNumber = '01') => request(`/fees/statement?rollNumber=${rollNumber}`),
  getFeeTransactions: (search = '') => request(`/fees/transactions?search=${encodeURIComponent(search)}`),
  recordFeePayment: (payload) =>
    request('/fees/record', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 6. Hostel
  getHostels: () => request('/hostel/list'),
  getHostelComplexes: () => request('/hostel/complexes'),
  createHostelComplex: (payload) =>
    request('/hostel/complexes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createHostel: (payload) =>
    request('/hostel/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getHostelDashboardStats: (hostel) =>
    request('/hostel/dashboard-stats' + (hostel && hostel !== 'ALL' ? `?hostel=${encodeURIComponent(hostel)}` : '')),
  getHostelRooms: (hostelId, floor, hostelName) => {
    const q = new URLSearchParams();
    if (hostelId) q.append('hostelId', hostelId);
    if (floor) q.append('floor', floor);
    if (hostelName) q.append('hostelName', hostelName);
    const qs = q.toString();
    return request(`/hostel/rooms${qs ? '?' + qs : ''}`);
  },
  createHostelRoom: (payload) =>
    request('/hostel/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteHostelRoom: (params) => {
    const q = new URLSearchParams();
    if (params.hostelName) q.append('hostelName', params.hostelName);
    if (params.roomNumber) q.append('roomNumber', params.roomNumber);
    if (params.floor) q.append('floor', params.floor);
    if (params.id) q.append('id', params.id);
    const qs = q.toString();
    return request(`/hostel/rooms${qs ? '?' + qs : ''}`, {
      method: 'DELETE',
    });
  },
  createHostelFloor: (payload) =>
    request('/hostel/floors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteHostelFloor: (params) => {
    const q = new URLSearchParams();
    if (params.hostelName) q.append('hostelName', params.hostelName);
    if (params.floor) q.append('floor', params.floor);
    const qs = q.toString();
    return request(`/hostel/floors${qs ? '?' + qs : ''}`, {
      method: 'DELETE',
    });
  },
  createHostelBed: (payload) =>
    request('/hostel/beds', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteHostelBed: (params = {}) => {
    const q = new URLSearchParams();
    if (params.hostelName) q.append('hostelName', params.hostelName);
    if (params.roomNumber) q.append('roomNumber', params.roomNumber);
    if (params.bedNumber) q.append('bedNumber', params.bedNumber);
    const qs = q.toString();
    return request(`/hostel/beds${qs ? '?' + qs : ''}`, {
      method: 'DELETE',
    });
  },
  allocateBed: (payload) =>
    request('/hostel/allocate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  transferBed: (payload) =>
    request('/hostel/transfer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  vacateBed: (studentRoll, reason) =>
    request('/hostel/vacate', {
      method: 'POST',
      body: JSON.stringify({ studentRoll, reason }),
    }),
  getMyResidence: (rollNumber = '01') => request(`/hostel/my-residence?rollNumber=${rollNumber}`),
  getComplaints: (params = {}) => {
    // Supports both legacy string (rollNumber) or object payload with filters
    let q = new URLSearchParams();
    if (typeof params === 'string') {
      q.append('rollNumber', params);
    } else if (typeof params === 'object' && params !== null) {
      if (params.rollNumber) q.append('rollNumber', params.rollNumber);
      if (params.category && params.category !== 'ALL') q.append('category', params.category);
      if (params.status && params.status !== 'ALL') q.append('status', params.status);
      if (params.assignedStaffId) q.append('assignedStaffId', params.assignedStaffId);
      if (params.needsReview !== undefined) q.append('needsReview', String(params.needsReview));
      if (params.search) q.append('search', params.search);
      if (params.hostel && params.hostel !== 'ALL') q.append('hostel', params.hostel);
      if (params.warden && params.warden !== 'ALL') q.append('warden', params.warden);
      if (params.isEscalated !== undefined) q.append('isEscalated', String(params.isEscalated));
      if (params.rating) q.append('rating', String(params.rating));
    }
    const qs = q.toString();
    return request(`/hostel/complaints${qs ? '?' + qs : ''}`);
  },
  previewAIComplaint: (text, categoryHint) =>
    request('/hostel/complaints/preview-ai', {
      method: 'POST',
      body: JSON.stringify({ text, categoryHint }),
    }),
  previewVisionComplaint: (imageBase64, filename, locationHint) =>
    request('/hostel/complaints/preview-vision', {
      method: 'POST',
      body: JSON.stringify({ imageBase64, filename, locationHint }),
    }),
  lodgeComplaint: (payload) =>
    request('/hostel/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAiMetrics: () => request('/hostel/complaints/ai-metrics'),
  getTriageComplaints: () => request('/hostel/complaints/triage'),
  updateComplaintStatus: (id, statusOrPayload, assignedStaff, resolutionNotes) => {
    const body = typeof statusOrPayload === 'object'
      ? statusOrPayload
      : { status: statusOrPayload, assignedStaff, resolutionNotes };
    return request(`/hostel/complaints/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  markComplaintCompleted: (id, notes) =>
    request(`/hostel/complaints/${id}/mark-completed`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  confirmComplaintCompleted: (id, payload) =>
    request(`/hostel/complaints/${id}/confirm-completed`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reopenComplaint: (id, payload) =>
    request(`/hostel/complaints/${id}/reopen`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uploadComplaintDocument: (id, payload) =>
    request(`/hostel/complaints/${id}/document`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminComplaintAction: (id, payload) =>
    request(`/hostel/complaints/${id}/admin-action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getComplaintMetrics: () => request('/hostel/complaints/metrics'),
  checkComplaintEscalations: () =>
    request('/hostel/complaints/check-escalations', {
      method: 'POST',
    }),
  reassignComplaint: (id, payload) =>
    request(`/hostel/complaints/${id}/reassign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getStaffRosterWithWorkload: () => request('/hostel/staff-roster'),
  getVisitors: () => request('/hostel/visitors'),
  issueVisitorPass: (payload) =>
    request('/hostel/visitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkInVisitor: (id, badgeNumber) =>
    request(`/hostel/visitors/${id}/checkin`, {
      method: 'PATCH',
      body: JSON.stringify({ badgeNumber }),
    }),
  checkOutVisitor: (id) =>
    request(`/hostel/visitors/${id}/checkout`, {
      method: 'PATCH',
    }),
  getHostelGatePasses: (status, hostel) => {
    const q = new URLSearchParams();
    if (status) q.append('status', status);
    if (hostel) q.append('hostel', hostel);
    const qs = q.toString();
    return request(`/hostel/gate-passes${qs ? '?' + qs : ''}`);
  },
  createHostelGatePass: (payload) =>
    request('/hostel/gate-passes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actionHostelGatePass: (id, action, remarks) =>
    request(`/hostel/gate-passes/${id}/action`, {
      method: 'PATCH',
      body: JSON.stringify({ action, remarks }),
    }),
  getHostelDocuments: (rollNumber) =>
    request(`/hostel/documents${rollNumber ? '?rollNumber=' + rollNumber : ''}`),
  verifyHostelDocument: (id, status, notes) =>
    request(`/hostel/documents/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),
  // 6b. Food Feedback & Mess Review
  getMessMenu: (date) => request(`/hostel/mess-menu${date ? '?date=' + date : ''}`),
  getWeeklyMessMenu: () => request('/hostel/mess-menu/weekly'),
  updateDailyMessMenu: (payload) =>
    request('/hostel/mess-menu', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  createFoodFeedback: (payload) =>
    request('/hostel/food-feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitFoodFeedback: (payload) =>
    request('/hostel/food-feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFoodFeedback: (params = {}) => {
    const q = new URLSearchParams();
    if (params.mealDate) q.append('mealDate', params.mealDate);
    if (params.mealType && params.mealType !== 'ALL') q.append('mealType', params.mealType);
    if (params.category && params.category !== 'ALL') q.append('category', params.category);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.hostel && params.hostel !== 'ALL') q.append('hostel', params.hostel);
    if (params.rating) q.append('rating', String(params.rating));
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/hostel/food-feedback${qs ? '?' + qs : ''}`);
  },
  getMyFoodFeedback: (params = {}) => {
    const q = new URLSearchParams();
    if (params.mealDate) q.append('mealDate', params.mealDate);
    if (params.mealType && params.mealType !== 'ALL') q.append('mealType', params.mealType);
    if (params.category && params.category !== 'ALL') q.append('category', params.category);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.rating) q.append('rating', String(params.rating));
    const qs = q.toString();
    return request(`/hostel/food-feedback/my${qs ? '?' + qs : ''}`);
  },
  getFoodFeedbackAnalytics: () => request('/hostel/food-feedback/analytics'),
  getFoodFeedbackById: (id) => request(`/hostel/food-feedback/${id}`),
  updateFoodFeedbackStatus: (id, payload) =>
    request(`/hostel/food-feedback/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  approveFoodFeedback: (id, payload = {}) =>
    request(`/hostel/food-feedback/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  respondToFoodFeedback: (id, payload) =>
    request(`/hostel/food-feedback/${id}/response`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addFoodFeedbackInternalNote: (id, note) =>
    request(`/hostel/food-feedback/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  forwardFoodFeedback: (id, note) =>
    request(`/hostel/food-feedback/${id}/forward`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  // 6c. Room Cleanliness Complaints
  lodgeCleanlinessComplaint: (payload) =>
    request('/hostel/cleanliness-complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitCleanlinessComplaint: (payload) =>
    request('/hostel/cleanliness-complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCleanlinessComplaints: (params = {}) => {
    const q = new URLSearchParams();
    if (params.hostel && params.hostel !== 'ALL') q.append('hostel', params.hostel);
    if (params.category && params.category !== 'ALL') q.append('category', params.category);
    if (params.priority && params.priority !== 'ALL') q.append('priority', params.priority);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.roomNumber) q.append('roomNumber', params.roomNumber);
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/hostel/cleanliness-complaints${qs ? '?' + qs : ''}`);
  },
  getMyCleanlinessComplaints: (params = {}) => {
    const q = new URLSearchParams();
    if (params.category && params.category !== 'ALL') q.append('category', params.category);
    if (params.priority && params.priority !== 'ALL') q.append('priority', params.priority);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    const qs = q.toString();
    return request(`/hostel/cleanliness-complaints/my${qs ? '?' + qs : ''}`);
  },
  getCleanlinessAnalytics: () => request('/hostel/cleanliness-complaints/analytics'),
  getCleanlinessComplaintById: (id) => request(`/hostel/cleanliness-complaints/${id}`),
  updateCleanlinessStatus: (id, payload) =>
    request(`/hostel/cleanliness-complaints/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  addCleanlinessInternalNote: (id, note) =>
    request(`/hostel/cleanliness-complaints/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  resolveCleanlinessComplaint: (id, payload) =>
    request(`/hostel/cleanliness-complaints/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyCleanlinessComplaint: (id, payload) =>
    request(`/hostel/cleanliness-complaints/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reopenCleanlinessComplaint: (id, payload) =>
    request(`/hostel/cleanliness-complaints/${id}/reopen`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  escalateCleanlinessComplaint: (id, reason) =>
    request(`/hostel/cleanliness-complaints/${id}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  uploadCleanlinessComplaintDocument: (id, payload) =>
    request(`/hostel/cleanliness-complaints/${id}/document`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // 6d. Hostel Requisitions & Indents
  getHostelIndents: (params = {}) => {
    const q = new URLSearchParams();
    if (params.hostel && params.hostel !== 'ALL') q.append('hostel', params.hostel);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.raisedBy && params.raisedBy !== 'ALL') q.append('raisedBy', params.raisedBy);
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/hostel/indents${qs ? '?' + qs : ''}`);
  },
  createHostelIndent: (payload) =>
    request('/hostel/indents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateHostelIndent: (id, payload) =>
    request(`/hostel/indents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  actionHostelIndent: (id, action, remarks) =>
    request(`/hostel/indents/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ action, remarks }),
    }),
  deleteHostelIndent: (id) =>
    request(`/hostel/indents/${id}`, {
      method: 'DELETE',
    }),

  // 6e. Resident Outstation Leaves
  getHostelLeaves: (params = {}) => {
    const q = new URLSearchParams();
    if (params.rollNumber && params.rollNumber !== 'ALL') q.append('rollNumber', params.rollNumber);
    if (params.hostel && params.hostel !== 'ALL') q.append('hostel', params.hostel);
    if (params.status && params.status !== 'ALL') q.append('status', params.status);
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/hostel/leaves${qs ? '?' + qs : ''}`);
  },
  createHostelLeave: (payload) =>
    request('/hostel/leaves', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateHostelLeave: (id, payload) =>
    request(`/hostel/leaves/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  actionHostelLeave: (id, action, remarks) =>
    request(`/hostel/leaves/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ action, remarks }),
    }),
  deleteHostelLeave: (id) =>
    request(`/hostel/leaves/${id}`, {
      method: 'DELETE',
    }),

  // 6f. Gate Passes (Update & Delete)
  updateHostelGatePass: (id, payload) =>
    request(`/hostel/gate-passes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteHostelGatePass: (id) =>
    request(`/hostel/gate-passes/${id}`, {
      method: 'DELETE',
    }),

  // 6g. Maintenance Complaints (Update & Delete)
  updateComplaint: (id, payload) =>
    request(`/hostel/complaints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteComplaint: (id) =>
    request(`/hostel/complaints/${id}`, {
      method: 'DELETE',
    }),

  // 6h. Cleanliness Complaints (Update & Delete)
  editCleanlinessComplaint: (id, payload) =>
    request(`/hostel/cleanliness-complaints/${id}/edit`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCleanlinessComplaint: (id) =>
    request(`/hostel/cleanliness-complaints/${id}`, {
      method: 'DELETE',
    }),

  // 6i. Food Feedback (Update & Delete)
  updateFoodFeedback: (id, payload) =>
    request(`/hostel/food-feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteFoodFeedback: (id) =>
    request(`/hostel/food-feedback/${id}`, {
      method: 'DELETE',
    }),

  // 6j. Visitors (Update & Delete)
  updateVisitor: (id, payload) =>
    request(`/hostel/visitors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteVisitor: (id) =>
    request(`/hostel/visitors/${id}`, {
      method: 'DELETE',
    }),

  // 6k. Residents Allocation & Management
  getHostelResidents: (params = {}) => {
    const q = new URLSearchParams();
    if (params.hostelId && params.hostelId !== 'ALL') q.append('hostelId', params.hostelId);
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/hostel/residents${qs ? '?' + qs : ''}`);
  },
  updateHostelResident: (rollNumber, payload) =>
    request(`/hostel/residents/${rollNumber}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteHostelResident: (rollNumber) =>
    request(`/hostel/residents/${rollNumber}`, {
      method: 'DELETE',
    }),

  // Warden Directory & CMS Full Dossier
  getWardens: () => request('/hostel/wardens'),
  getWardenProfile: (id) => request(`/hostel/wardens/${encodeURIComponent(id)}`),
  deleteWarden: (id) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createWarden: (payload) =>
    request('/hostel/wardens', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateWardenStatus: (id, status, reason = 'Administrative decision') =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),
  updateWardenDutyStatus: (id, dutyStatus, reason = 'Duty status updated', relievingWarden = null) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/duty-status`, {
      method: 'PATCH',
      body: JSON.stringify({ dutyStatus, reason, relievingWarden }),
    }),
  getStaffLeaves: () => request('/hostel/staff-leaves'),
  applyStaffLeave: (payload) =>
    request('/hostel/staff-leaves', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStaffLeaveStatus: (id, status, remarks = '') =>
    request(`/hostel/staff-leaves/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, remarks }),
    }),
  updateWardenProfile: (id, payload) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/profile`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  addWardenDocument: (id, doc) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/documents`, {
      method: 'POST',
      body: JSON.stringify(doc),
    }),
  deleteWardenDocument: (id, docId) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`, {
      method: 'DELETE',
    }),
  // Warden Pending Operational Tasks
  getWardenPendingTasks: (id, params = {}) => {
    const q = new URLSearchParams();
    if (params.status && params.status !== 'ALL') q.set('status', params.status);
    if (params.category && params.category !== 'ALL') q.set('category', params.category);
    if (params.priority && params.priority !== 'ALL') q.set('priority', params.priority);
    const qs = q.toString();
    return request(`/hostel/wardens/${encodeURIComponent(id)}/pending-tasks${qs ? `?${qs}` : ''}`);
  },
  updateWardenPendingTaskStatus: (id, taskId, payload) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/pending-tasks/${encodeURIComponent(taskId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  batchActionWardenPendingTasks: (id, payload) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/pending-tasks/batch-action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Warden Granular Permissions
  getAllWardenPermissions: () => request('/hostel/wardens/permissions'),
  getWardenPermissions: (id) => request(`/hostel/wardens/${encodeURIComponent(id)}/permissions`),
  updateWardenPermissions: (id, permissions, applyToAll = false) =>
    request(`/hostel/wardens/${encodeURIComponent(id)}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions, applyToAll }),
    }),
  applyWardenPermissionsToAll: (permissions) =>
    request('/hostel/wardens/permissions/apply-all', {
      method: 'POST',
      body: JSON.stringify({ permissions }),
    }),

  // Hostel Attendance Roll Call & Records
  getHostelAttendance: (params = {}) => {
    const q = new URLSearchParams();
    if (params.hostel) q.set('hostel', params.hostel);
    if (params.date) q.set('date', params.date);
    if (params.session) q.set('session', params.session);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return request(`/hostel/attendance${qs}`);
  },
  getHostelAttendanceById: (id) => request(`/hostel/attendance/${encodeURIComponent(id)}`),
  getHostelRoster: (hostelName) => request(`/hostel/attendance/roster/${encodeURIComponent(hostelName)}`),
  getStudentLatestHostelAttendance: (identifier) => request(`/hostel/attendance/student/${encodeURIComponent(identifier)}`),
  submitHostelAttendance: (payload) =>
    request('/hostel/attendance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Hostel Rules & Curfew Policies
  getHostelRules: () => request('/hostel/rules'),
  addHostelRule: (payload) =>
    request('/hostel/rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateHostelRule: (id, payload) =>
    request(`/hostel/rules/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteHostelRule: (id) =>
    request(`/hostel/rules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  resetHostelRules: () =>
    request('/hostel/rules/reset', {
      method: 'POST',
    }),


  // 7. Canteen & Mess Operations Directorate
  getCanteenMenu: () => request('/canteen/menu'),
  addFoodItem: (payload) =>
    request('/canteen/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleFoodAvailability: (id) => request(`/canteen/menu/${id}/toggle`, { method: 'PATCH' }),
  getCanteenOrders: () => request('/canteen/orders'),
  placeCanteenOrder: (payload) =>
    request('/canteen/order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCanteenOrderStatus: (id, status) =>
    request(`/canteen/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  topUpCanteenWallet: (amount, rollNumber = '01') =>
    request('/canteen/wallet/topup', {
      method: 'POST',
      body: JSON.stringify({ amount, rollNumber }),
    }),
  getCanteenHostellers: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/canteen/hostellers${q ? `?${q}` : ''}`);
  },
  getCanteenHostelFeeStatus: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/canteen/hostellers/fee-status${q ? `?${q}` : ''}`);
  },
  getCanteenBiometricStudents: (query = '') =>
    request(`/canteen/biometric/students${query ? `?query=${encodeURIComponent(query)}` : ''}`),
  registerCanteenBiometric: (payload) =>
    request('/canteen/biometric/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleCanteenBiometricStatus: (payload) =>
    request('/canteen/biometric/status', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getCanteenBiometricDevices: () => request('/canteen/biometric/devices'),
  getCanteenBiometricLogs: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/canteen/biometric/logs${q ? `?${q}` : ''}`);
  },
  verifyCanteenMealAccess: (payload) =>
    request('/canteen/meals/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCanteenMealAttendance: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/canteen/meals/attendance${q ? `?${q}` : ''}`);
  },
  getCanteenDailyMealSummary: (dateStr) =>
    request(`/canteen/meals/daily-summary${dateStr ? `?date=${encodeURIComponent(dateStr)}` : ''}`),
  getCanteenAbsentStudents: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/canteen/meals/absent-students${q ? `?${q}` : ''}`);
  },
  getCanteenDailyFoodConsumption: (dateStr) =>
    request(`/canteen/food-consumption/daily${dateStr ? `?date=${encodeURIComponent(dateStr)}` : ''}`),
  logCanteenFoodConsumption: (payload) =>
    request('/canteen/food-consumption', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCanteenInventory: (category = 'All') =>
    request(`/canteen/inventory?category=${encodeURIComponent(category)}`),
  recordCanteenInventoryTransaction: (payload) =>
    request('/canteen/inventory/transaction', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCanteenDailyReport: (dateStr) =>
    request(`/canteen/reports/daily${dateStr ? `?date=${encodeURIComponent(dateStr)}` : ''}`),
  getCanteenFinancialReport: () => request('/canteen/reports/financial'),

  // 8. CMS (Notices, Holidays, Blogs, Feedback)
  getNotices: (search = '', tag = '') =>
    request(`/cms/notices?search=${encodeURIComponent(search)}&tag=${encodeURIComponent(tag)}`),
  getHolidays: () => request('/cms/holidays'),
  getBlogs: (tag = '') => request(`/cms/blogs?tag=${encodeURIComponent(tag)}`),
  createBlog: (payload) =>
    request('/cms/blogs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  likeBlog: (id) => request(`/cms/blogs/${id}/like`, { method: 'POST' }),
  submitFeedback: (payload) =>
    request('/cms/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBiometricLogs: (direction = 'ALL') => request(`/cms/biometric-logs?direction=${direction}`),

  // 9. Admin & Staff Rosters
  getAdminMetrics: () => request('/admin/metrics'),
  getAdminDiagnostics: () => request('/admin/diagnostics'),
  getSecurityAlerts: () => request('/admin/security-alerts'),
  getAdminIncidents: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/incidents${q ? '?' + q : ''}`);
  },
  updateAdminIncident: (id, payload) =>
    request(`/admin/incidents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getAdminSystemLogs: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/system-logs${q ? '?' + q : ''}`);
  },
  getAdminSessions: () => request('/admin/sessions'),
  revokeAdminSession: (id) => request(`/admin/sessions/${id}/revoke`, { method: 'POST' }),
  getAdminIntegrations: () => request('/admin/integrations'),
  testAdminIntegration: (id) => request(`/admin/integrations/${id}/test`, { method: 'POST' }),
  getAdminUsers: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/users${q ? '?' + q : ''}`);
  },
  updateAdminUserStatus: (id, isActive) =>
    request(`/admin/users/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ isActive }),
    }),
  updateAdminUserRole: (id, role, department) =>
    request(`/admin/users/${id}/role`, {
      method: 'POST',
      body: JSON.stringify({ role, department }),
    }),
  resetAdminUserPassword: (id) =>
    request(`/admin/users/${id}/reset-password`, { method: 'POST' }),
  getAdminBackups: () => request('/admin/backups'),
  triggerAdminBackup: () => request('/admin/backups/create', { method: 'POST' }),
  restoreAdminBackup: (id, confirmationCode) =>
    request(`/admin/backups/${id}/restore`, {
      method: 'POST',
      body: JSON.stringify({ confirmationCode }),
    }),
  getAdminApprovals: () => request('/admin/approvals'),
  decideAdminApproval: (id, decision, reason) => {
    const payload = typeof decision === 'object' && decision !== null
      ? { decision: decision.decision, reason: decision.reason || decision.justification }
      : { decision, reason };
    return request(`/admin/approvals/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  saveAdminRbacPermissions: (roleKey, permissions) =>
    request('/admin/rbac/permissions', {
      method: 'POST',
      body: JSON.stringify({ roleKey, permissions }),
    }),
  saveAdminSettings: (settings) =>
    request('/admin/settings', {
      method: 'POST',
      body: JSON.stringify(settings),
    }),
  createAdminUser: (userData) =>
    request('/admin/users/create', {
      method: 'POST',
      body: JSON.stringify(userData),
    }),
  getStaffRosters: (type = 'All', search = '') =>
    request(`/admin/staff?type=${type}&search=${encodeURIComponent(search)}`),
  createStaff: (payload) =>
    request('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteStaff: (id) => request(`/admin/staff/${id}`, { method: 'DELETE' }),
  getAuditLogs: (search = '') => request(`/admin/audit-logs?search=${encodeURIComponent(search)}`),

  // 10. AI Campus Assistant
  askChatbot: (message, history = [], context = {}, user = null) =>
    request('/chatbot/query', {
      method: 'POST',
      body: JSON.stringify({ message, history, context, user }),
    }),

  // 11. Autonomous Examination Management (CoE)
  getExamDashboardStats: () => request('/exams/dashboard-stats'),
  getExamCycles: () => request('/exams/cycles'),
  createExamCycle: (payload) =>
    request('/exams/cycles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  transitionExamCycle: (id, status) =>
    request(`/exams/cycles/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  getExamTimetable: () => request('/exams/timetable'),
  createExamTimetableSlot: (payload) =>
    request('/exams/timetable', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getExamSeating: () => request('/exams/seating'),
  autoOptimizeExamSeating: () =>
    request('/exams/seating/auto-optimize', {
      method: 'POST',
    }),
  getExamHallTickets: () => request('/exams/hall-tickets'),
  getExamModerationMarks: (subjectCode = 'CS501') =>
    request(`/exams/moderation/${subjectCode}`),
  getExamGradeRoster: () => request('/exams/results/roster'),
  getExamReevaluations: () => request('/exams/re-evaluation'),
  getExamCirculars: () => request('/exams/circulars'),
  publishExamNotice: (data) =>
    request('/exams/notices', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getExamSchedules: () => request('/exam-cell/schedules'),
  createExamSchedule: (payload) =>
    request('/exam-cell/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  publishExamResults: (examCode) =>
    request('/exam-cell/publish-results', {
      method: 'POST',
      body: JSON.stringify({ examCode }),
    }),

  // 12. Central Library Information System
  getLibraryDashboardStats: () => request('/library/dashboard-stats'),
  getLibraryBooks: (search = '', department = '', category = '') => {
    const q = new URLSearchParams({ search, department, category }).toString();
    return request(`/library/books?${q}`);
  },
  createLibraryBook: (payload) =>
    request('/library/books', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLibraryCopies: (bookId = '') =>
    request(`/library/copies${bookId ? `?bookId=${bookId}` : ''}`),
  registerLibraryCopy: (payload) =>
    request('/library/copies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLibraryCopyStatus: (copyId, payload) =>
    request(`/library/copies/${copyId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getLibraryTransactions: (studentRoll = '', status = '') => {
    const q = new URLSearchParams();
    if (studentRoll) q.append('studentRoll', studentRoll);
    if (status) q.append('status', status);
    return request(`/library/transactions?${q.toString()}`);
  },
  issueLibraryBook: (payload) =>
    request('/library/issue', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  issueBook: (payload) =>
    request('/library/issue', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  returnLibraryBook: (transactionId) =>
    request('/library/return', {
      method: 'POST',
      body: JSON.stringify({ transactionId }),
    }),
  returnBook: (transactionId) =>
    request('/library/return', {
      method: 'POST',
      body: JSON.stringify({ transactionId }),
    }),
  renewLibraryBook: (transactionId) =>
    request('/library/renew', {
      method: 'POST',
      body: JSON.stringify({ transactionId }),
    }),
  getLibraryReservations: () => request('/library/reservations'),
  createLibraryReservation: (payload) =>
    request('/library/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelLibraryReservation: (id) =>
    request(`/library/reservations/${id}`, {
      method: 'DELETE',
    }),
  getLibraryFines: () => request('/library/fines'),
  settleLibraryFine: (payload) =>
    request('/library/fines/settle', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  waiveLibraryFine: (payload) =>
    request('/library/fines/waive', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLibraryAcquisitions: () => request('/library/acquisitions'),
  createLibraryAcquisition: (payload) =>
    request('/library/acquisitions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLibraryDigitalResources: (search = '') =>
    request(`/library/digital-resources${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getLibraryPolicies: () => request('/library/policies'),

  // 13. Placement
  getPlacementApplications: (driveId) =>
    request(`/placement/applications${driveId ? '?driveId=' + driveId : ''}`),

  // 14. Transport Fleet

  // 15. Staff (Labs & Campus Operations)
  getLabEquipment: (department = '') =>
    request(`/staff/equipment${department ? '?department=' + department : ''}`),
  updateEquipmentStatus: (code, condition) =>
    request(`/staff/equipment/${code}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ condition }),
    }),
  getStaffDashboardStats: () => request('/staff/dashboard-stats'),
  getStaffTickets: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/staff/tickets${q ? '?' + q : ''}`);
  },
  createStaffTicket: (payload) =>
    request('/staff/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStaffTicketStatus: (id, status, resolutionDetails, cancelReason) =>
    request(`/staff/tickets/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, resolutionDetails, cancelReason }),
    }),
  assignStaffTicket: (id, assignedTo) =>
    request(`/staff/tickets/${id}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedTo }),
    }),
  addStaffTicketComment: (id, comment, isInternal = false) =>
    request(`/staff/tickets/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ comment, isInternal }),
    }),
  getStaffVisitors: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/staff/visitors${q ? '?' + q : ''}`);
  },
  createStaffVisitor: (payload) =>
    request('/staff/visitors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actionStaffVisitor: (id, action, badgeNumber) =>
    request(`/staff/visitors/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, badgeNumber }),
    }),
  getStaffDispatches: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/staff/dispatches${q ? '?' + q : ''}`);
  },
  createStaffDispatch: (payload) =>
    request('/staff/dispatches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStaffDispatchStatus: (id, status, notes) =>
    request(`/staff/dispatches/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),

  // 16. Workflow & Multi-Stage Approvals
  getWorkflowRequests: () => request('/workflow/requests'),
  createWorkflowRequest: (payload) =>
    request('/workflow/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actionWorkflowRequest: (id, action, notes) =>
    request(`/workflow/requests/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, notes }),
    }),

  // 18. Campus Transit & Logistics Operations
  getTransportDashboardStats: () => request('/transport/dashboard-stats'),
  getTransportFleet: () => request('/transport/fleet'),
  createTransportVehicle: (payload) =>
    request('/transport/fleet', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportVehicle: (id, payload) =>
    request(`/transport/fleet/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportVehicle: (id) =>
    request(`/transport/fleet/${id}`, {
      method: 'DELETE',
    }),
  updateVehicleStatus: (id, status, notes) =>
    request(`/transport/fleet/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),
  updateVehicleCompliance: (id, compliance) =>
    request(`/transport/fleet/${id}/compliance`, {
      method: 'PATCH',
      body: JSON.stringify(compliance),
    }),
  getTransportDrivers: () => request('/transport/drivers'),
  createTransportDriver: (payload) =>
    request('/transport/drivers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportDriver: (id, payload) =>
    request(`/transport/drivers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportDriver: (id) =>
    request(`/transport/drivers/${id}`, {
      method: 'DELETE',
    }),
  getTransportRoutes: () => request('/transport/routes'),
  createTransportRoute: (payload) =>
    request('/transport/routes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportRoute: (id, payload) =>
    request(`/transport/routes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportRoute: (id) =>
    request(`/transport/routes/${id}`, {
      method: 'DELETE',
    }),
  updateRouteDisruption: (id, disruptionNotice) =>
    request(`/transport/routes/${id}/disruption`, {
      method: 'PATCH',
      body: JSON.stringify({ disruptionNotice }),
    }),
  getTransportPasses: () => request('/transport/passes'),
  allocateTransport: (payload) =>
    request('/transport/passes/allocate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actionTransportPass: (id, action, notes) =>
    request(`/transport/passes/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, notes }),
    }),
  deleteTransportPass: (id) =>
    request(`/transport/passes/${id}`, {
      method: 'DELETE',
    }),
  getTransportTrips: () => request('/transport/trips'),
  createTransportTrip: (payload) =>
    request('/transport/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actionTransportTrip: (id, action, payload = {}) =>
    request(`/transport/trips/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, ...payload }),
    }),
  getTransportTelemetry: () => request('/transport/telemetry'),
  updateTransportTelemetry: (vehicleNumber, payload) =>
    request(`/transport/telemetry/${vehicleNumber}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Advanced Operations & Sections
  getTransportBoarding: (date) =>
    request(`/transport/boarding${date ? '?date=' + date : ''}`),
  recordTransportBoarding: (payload) =>
    request('/transport/boarding', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransportMaintenance: () => request('/transport/maintenance'),
  createTransportMaintenance: (payload) =>
    request('/transport/maintenance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportMaintenance: (id, payload) =>
    request(`/transport/maintenance/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportMaintenance: (id) =>
    request(`/transport/maintenance/${id}`, {
      method: 'DELETE',
    }),

  getTransportFuelLogs: () => request('/transport/fuel'),
  createTransportFuelLog: (payload) =>
    request('/transport/fuel', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportFuelLog: (id, payload) =>
    request(`/transport/fuel/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportFuelLog: (id) =>
    request(`/transport/fuel/${id}`, {
      method: 'DELETE',
    }),

  getTransportFees: () => request('/transport/fees'),
  createTransportFeeRecord: (payload) =>
    request('/transport/fees', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportFeeRecord: (id, payload) =>
    request(`/transport/fees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportFeeRecord: (id) =>
    request(`/transport/fees/${id}`, {
      method: 'DELETE',
    }),

  getTransportCompliance: () => request('/transport/compliance'),
  updateTransportCompliance: (busNumber, payload) =>
    request(`/transport/compliance/${busNumber}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getTransportComplaints: () => request('/transport/complaints'),
  createTransportComplaint: (payload) =>
    request('/transport/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportComplaint: (id, payload) =>
    request(`/transport/complaints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportComplaint: (id) =>
    request(`/transport/complaints/${id}`, {
      method: 'DELETE',
    }),

  getTransportAccidents: () => request('/transport/accidents'),
  createTransportAccident: (payload) =>
    request('/transport/accidents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportAccident: (id, payload) =>
    request(`/transport/accidents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportAccident: (id) =>
    request(`/transport/accidents/${id}`, {
      method: 'DELETE',
    }),

  getTransportParking: () => request('/transport/parking'),
  createTransportParking: (payload) =>
    request('/transport/parking', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportParking: (id, payload) =>
    request(`/transport/parking/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportParking: (id) =>
    request(`/transport/parking/${id}`, {
      method: 'DELETE',
    }),

  getTransportStaffAttendance: (date) =>
    request(`/transport/staff-attendance${date ? '?date=' + date : ''}`),
  recordTransportStaffAttendance: (payload) =>
    request('/transport/staff-attendance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransportNotifications: () => request('/transport/notifications'),
  createTransportNotification: (payload) =>
    request('/transport/notifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteTransportNotification: (id) =>
    request(`/transport/notifications/${id}`, {
      method: 'DELETE',
    }),

  getTransportRequests: () => request('/transport/requests'),
  createTransportRequest: (payload) =>
    request('/transport/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  decideTransportRequest: (id, payload) =>
    request(`/transport/requests/${id}/decision`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportRequest: (id) =>
    request(`/transport/requests/${id}`, {
      method: 'DELETE',
    }),

  getTransportSafetyInspections: () => request('/transport/safety-inspections'),
  createTransportSafetyInspection: (payload) =>
    request('/transport/safety-inspections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransportSchedules: () => request('/transport/schedules'),
  createTransportSchedule: (payload) =>
    request('/transport/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransportInventory: () => request('/transport/inventory'),
  createTransportInventory: (payload) =>
    request('/transport/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransportInventory: (id, payload) =>
    request(`/transport/inventory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransportInventory: (id) =>
    request(`/transport/inventory/${id}`, {
      method: 'DELETE',
    }),

  getTransportPolicies: () => request('/transport/policies'),
  updateTransportPolicies: (payload) =>
    request('/transport/policies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTransportPermissions: (role) =>
    request(`/transport/permissions${role ? '?role=' + role : ''}`),
  updateTransportPermission: (payload) =>
    request('/transport/permissions', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // 19. Training & Placement Cell Operations
  getPlacementDashboardStats: () => request('/placement/dashboard-stats'),
  getPlacementCompanies: () => request('/placement/companies'),
  createPlacementCompany: (payload) =>
    request('/placement/companies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPlacementDrives: () => request('/placement/drives'),
  createPlacementDrive: (payload) =>
    request('/placement/drives', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePlacementDriveStatus: (id, status) =>
    request(`/placement/drives/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  evaluateDriveEligibility: (id) => request(`/placement/drives/${id}/evaluate`),
  checkPlacementEligibility: (driveId, studentRoll) =>
    request('/placement/check-eligibility', {
      method: 'POST',
      body: JSON.stringify({ driveId, studentRoll }),
    }),
  registerPlacementApplication: (payload) =>
    request('/placement/applications/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getStudentPlacementApplications: (studentRoll) =>
    request(`/placement/student/applications${studentRoll ? '?studentRoll=' + encodeURIComponent(studentRoll) : ''}`),
  getStudentPlacementOffers: (studentRoll) =>
    request(`/placement/student/offers${studentRoll ? '?studentRoll=' + encodeURIComponent(studentRoll) : ''}`),
  applyToPlacementDrive: (driveId, cgpa) =>
    request('/placement/apply', {
      method: 'POST',
      body: JSON.stringify({ driveId, cgpa }),
    }),
  getPlacementApplications: (driveId) =>
    request(`/placement/applications${driveId ? '?driveId=' + driveId : ''}`),
  advancePlacementApplicationStage: (id, payload) =>
    request(`/placement/applications/${id}/advance`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  releasePlacementOffer: (payload) =>
    request('/placement/offers/release', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actionPlacementOffer: (id, action, notes) =>
    request(`/placement/offers/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, notes }),
    }),

  // 14. Accounts & Finance
  getFeeDashboardStats: (query = {}) => {
    const q = new URLSearchParams(query).toString();
    return request(`/fees/dashboard-stats${q ? '?' + q : ''}`);
  },
  getPaymentVerifications: (status = 'ALL', search = '') => {
    const q = new URLSearchParams({ status, search }).toString();
    return request(`/fees/payment-verifications?${q}`);
  },
  uploadPaymentProof: (payload) =>
    request('/fees/payment-proof', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  approvePaymentProof: (id) =>
    request(`/fees/payment-verifications/${id}/approve`, {
      method: 'POST',
    }),
  rejectPaymentProof: (id, rejectionReason) =>
    request(`/fees/payment-verifications/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ rejectionReason }),
    }),
  getFeeStructures: () => request('/fees/structures'),
  createFeeStructure: (payload) =>
    request('/fees/structures', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFeeTransactions: (search = '') =>
    request(`/fees/transactions${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  recordFeePayment: (payload) =>
    request('/fees/record', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFeeStatement: (rollNumber = '2305201001') =>
    request(`/fees/statement?rollNumber=${encodeURIComponent(rollNumber)}`),
  getScholarships: () => request('/fees/scholarships'),
  sanctionScholarship: (payload) =>
    request('/fees/scholarships', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFinancialReports: (type = 'DAILY_COLLECTION') =>
    request(`/fees/reports?type=${encodeURIComponent(type)}`),
  getStudentFinancialDocuments: (rollNumber = '') =>
    request(`/fees/documents${rollNumber ? `?rollNumber=${encodeURIComponent(rollNumber)}` : ''}`),

  // Comprehensive Accounts & Finance ERP
  getFinanceConfig: (key) => request(`/fees/config/${encodeURIComponent(key)}`),
  saveFinanceConfig: (key, payload) =>
    request(`/fees/config/${encodeURIComponent(key)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getStudentLedgers: (search = '') =>
    request(`/fees/ledgers${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  saveStudentLedger: (payload) =>
    request('/fees/ledgers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFinanceVendors: (search = '') =>
    request(`/fees/vendors${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  saveFinanceVendor: (payload) =>
    request('/fees/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFinanceVendorBills: (status = 'ALL', search = '') =>
    request(`/fees/bills?status=${encodeURIComponent(status)}&search=${encodeURIComponent(search)}`),
  saveFinanceVendorBill: (payload) =>
    request('/fees/bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  approveFinanceVendorBill: (id, notes = '') =>
    request(`/fees/bills/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  payFinanceVendorBill: (id, payload) =>
    request(`/fees/bills/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getChartOfAccounts: () => request('/fees/chart-of-accounts'),
  saveChartOfAccounts: (payload) =>
    request('/fees/chart-of-accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getJournalEntries: (search = '') =>
    request(`/fees/journal${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  saveJournalEntry: (payload) =>
    request('/fees/journal', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFinancialAuditLogs: (search = '') =>
    request(`/fees/audit-logs${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  addFinancialAuditLog: (payload) =>
    request('/fees/audit-logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetFinanceDemoData: (confirmToken) =>
    request('/fees/reset-demo', {
      method: 'POST',
      body: JSON.stringify({ confirmToken }),
    }),
  getHostelFeeOverview: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/fees/hostel-overview${q ? `?${q}` : ''}`);
  },

  // 22. Faculty Portal Academic Operations
  getFacultyDashboard: () => request('/faculty/dashboard'),
  getFacultyAssignments: () => request('/faculty/assignments'),
  getFacultyAttendanceSessions: (subjectCode = 'CS501', section = 'Section A') =>
    request(`/faculty/attendance/sessions?subjectCode=${encodeURIComponent(subjectCode)}&section=${encodeURIComponent(section)}`),
  submitFacultyAttendance: (payload) =>
    request('/faculty/attendance/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFacultyQuizzes: (subjectCode = '', section = '') =>
    request(`/faculty/quizzes?subjectCode=${encodeURIComponent(subjectCode)}&section=${encodeURIComponent(section)}`),
  createFacultyQuiz: (payload) =>
    request('/faculty/quizzes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  publishFacultyQuiz: (id) =>
    request(`/faculty/quizzes/${id}/publish`, {
      method: 'PUT',
    }),
  deleteFacultyQuiz: (id) =>
    request(`/faculty/quizzes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getStudentQuizzes: async () => {
    try {
      const res = await request('/exams/student/quizzes');
      if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
        return res;
      }
    } catch (err) {
      console.warn('[api] getStudentQuizzes network fallback:', err.message);
    }
    return {
      success: true,
      data: getOfflineStudentQuizzes(),
    };
  },
  submitStudentQuiz: async (id, answers) => {
    try {
      const res = await request(`/exams/student/quizzes/${encodeURIComponent(id)}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      if (res && res.success && res.data) {
        return res;
      }
    } catch (err) {
      console.warn('[api] submitStudentQuiz network fallback:', err.message);
    }
    return submitOfflineStudentQuiz(id, answers);
  },
  getFacultyPerformance: (subjectCode = 'CS501', section = 'Section A') =>
    request(`/faculty/performance?subjectCode=${encodeURIComponent(subjectCode)}&section=${encodeURIComponent(section)}`),
  getFacultyEarlyWarning: (subjectCode = 'CS501', section = 'Section A') =>
    request(`/faculty/early-warning?subjectCode=${encodeURIComponent(subjectCode)}&section=${encodeURIComponent(section)}`),
  logFacultyIntervention: (payload) =>
    request('/faculty/early-warning/intervention', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 23. HOD Department Academic Governance Operations
  getHodDashboard: (deptCode = 'CSE') =>
    request(`/hod/dashboard?deptCode=${encodeURIComponent(deptCode)}`),
  getHodApprovalQueue: () => request('/hod/approval-queue'),
  hodApproveMarks: (id) =>
    request('/hod/approve', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),
  hodRejectMarks: (id, rejectionReason) =>
    request('/hod/reject', {
      method: 'POST',
      body: JSON.stringify({ id, rejectionReason }),
    }),
  hodUnlockMarks: (id, reason = '') =>
    request('/hod/unlock', {
      method: 'POST',
      body: JSON.stringify({ id, reason }),
    }),
  getHodAtRiskStudents: () => request('/hod/at-risk'),
  logHodIntervention: (payload) =>
    request('/hod/interventions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkDispatchHodNotices: (count = 3) =>
    request('/hod/interventions/bulk-dispatch', {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),
  getHodAuditLogs: () => request('/hod/audit-logs'),
  getHodAcademicStructure: (deptCode = 'CSE') =>
    request(`/hod/academic-structure?deptCode=${encodeURIComponent(deptCode)}`),
  getHodBatchesAndSections: (deptCode = 'CSE') =>
    request(`/hod/batches-sections?deptCode=${encodeURIComponent(deptCode)}`),
  allocateHodClassAdvisor: (payload) =>
    request('/hod/allocate-advisor', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getHodFacultyWorkload: (deptCode = 'CSE') =>
    request(`/hod/faculty-workload?deptCode=${encodeURIComponent(deptCode)}`),
  getHodAttendanceMonitoring: (deptCode = 'CSE') =>
    request(`/hod/attendance-monitoring?deptCode=${encodeURIComponent(deptCode)}`),
  getHodAcademicPerformance: (deptCode = 'CSE') =>
    request(`/hod/academic-performance?deptCode=${encodeURIComponent(deptCode)}`),
  getHodFacultyAllocations: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/hod/faculty-allocations${q ? `?${q}` : ''}`);
  },
  allocateHodFacultySubject: (payload) =>
    request('/hod/faculty-allocations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  allocateStudentSection: (id, section, semester) =>
    request(`/students/${encodeURIComponent(id)}/allocate-section`, {
      method: 'POST',
      body: JSON.stringify({ section, semester }),
    }),

  // 24. Report Generation Module APIs
  getReportFilters: () => request('/reports/filters'),
  getAttendanceReport: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/reports/attendance${q ? '?' + q : ''}`);
  },
  getCgpaReport: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/reports/cgpa${q ? '?' + q : ''}`);
  },
  getSgpaReport: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/reports/sgpa${q ? '?' + q : ''}`);
  },
  getDocumentReport: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/reports/documents${q ? '?' + q : ''}`);
  },
  getFeesReport: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/reports/fees${q ? '?' + q : ''}`);
  },
  downloadReportExcel: async (params = {}) => {
    const q = new URLSearchParams(params).toString();
    const token = localStorage.getItem('collegeflow_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(`${API_BASE_URL}/reports/export${q ? '?' + q : ''}`, { headers });
    if (!res.ok) {
      throw new Error(`Failed to export report: HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition');
    let filename = `ApnaCampus_Report_${params.reportType || 'data'}_${new Date().toISOString().split('T')[0]}.xlsx`;
    if (disposition && disposition.includes('filename=')) {
      const match = disposition.match(/filename="?([^"]+)"?/);
      if (match && match[1]) filename = match[1];
    }
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(downloadUrl);
    return { success: true, filename };
  },

  // 25. Admissions & Intake Pipeline
  getAdmissionStats: () => request('/admission/stats'),
  getApplicants: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admission/applicants${q ? '?' + q : ''}`);
  },
  getApplicantById: (id) => request(`/admission/applicants/${id}`),
  applyPublicAdmission: (data) =>
    request('/admission/apply', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  trackApplication: (applicationNo) =>
    request(`/admission/track/${encodeURIComponent(applicationNo)}`),
  getPublicAdmissionProgrammes: () => request('/admission/programmes'),
  createApplicant: (data) =>
    request('/admission/applicants', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  verifyApplicant: (id) =>
    request(`/admission/applicants/${id}/verify`, {
      method: 'PATCH',
    }),
  rejectApplicant: (id, reason) =>
    request(`/admission/applicants/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  approveAndEnrollApplicant: (id) =>
    request(`/admission/applicants/${id}/approve`, {
      method: 'POST',
    }),
  updateApplicant: (id, data) =>
    request(`/admission/applicants/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // 26. Account Activation & Password Recovery
  verifyActivationToken: (token) => request(`/auth/verify-activation-token?token=${encodeURIComponent(token)}`),
  activateAccount: async (token, newPassword) => {
    const response = await request('/auth/activate-account', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
    if (response.success && response.accessToken) {
      localStorage.setItem('collegeflow_token', response.accessToken);
      localStorage.setItem('collegeflow_user', JSON.stringify(response.user));
    }
    return response;
  },
  forgotPassword: (identifier) =>
    request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),
  resetPassword: (resetToken, newPassword) =>
    request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ resetToken, newPassword }),
    }),

  // 27. Normalized Academic Hierarchy & Course Allocation
  getProgrammes: () => request('/academics/programmes'),
  createProgramme: (data) =>
    request('/academics/programmes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateProgramme: (id, data) =>
    request(`/academics/programmes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getAcademicYears: () => request('/academics/academic-years'),
  createAcademicYear: (data) =>
    request('/academics/academic-years', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getCourseOfferings: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/academics/course-offerings${q ? '?' + q : ''}`);
  },
  createCourseOffering: (data) =>
    request('/academics/course-offerings', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  assignFacultyToCourse: (data) =>
    request('/academics/faculty-assignments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getStudentEnrollments: (studentId) => request(`/academics/enrollments/${studentId}`),
  promoteStudentSemester: (data) =>
    request('/academics/progression/promote', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // 35. Automated Timetable Management System
  getTimetables: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables${q ? '?' + q : ''}`);
  },
  getTimetableById: (id) => request(`/timetables/${id}`),
  getTimetableConflicts: (id) => request(`/timetables/${id}/conflicts`),
  getTimetableRooms: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/rooms${q ? '?' + q : ''}`);
  },
  createTimetableRoom: (data) =>
    request('/timetables/rooms', { method: 'POST', body: JSON.stringify(data) }),
  updateTimetableRoom: (id, data) =>
    request(`/timetables/rooms/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTimetableRoom: (id) =>
    request(`/timetables/rooms/${id}`, { method: 'DELETE' }),
  getTimetableConfig: (academicYear = '2026-27', department = 'CSE') => {
    const q = new URLSearchParams({ academicYear, department }).toString();
    return request(`/timetables/config?${q}`);
  },
  updateTimetableConfig: (academicYear, department, data) => {
    const q = new URLSearchParams({ academicYear, department }).toString();
    return request(`/timetables/config?${q}`, { method: 'PUT', body: JSON.stringify(data) });
  },
  getFacultyAvailability: (facultyId) => {
    const q = facultyId ? `?facultyId=${facultyId}` : '';
    return request(`/timetables/faculty-availability${q}`);
  },
  setFacultyAvailability: (data) =>
    request('/timetables/faculty-availability', { method: 'POST', body: JSON.stringify(data) }),
  preValidateTimetable: (data) =>
    request('/timetables/pre-validate', { method: 'POST', body: JSON.stringify(data) }),
  generateTimetable: (data) =>
    request('/timetables/generate', { method: 'POST', body: JSON.stringify(data) }),
  getTimetableJob: (id) => request(`/timetables/generation-jobs/${id}`),
  cancelTimetableJob: (id) =>
    request(`/timetables/generation-jobs/${id}/cancel`, { method: 'POST' }),
  updateTimetableEntry: (timetableId, entryId, data) =>
    request(`/timetables/${timetableId}/entries/${entryId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  submitTimetableForApproval: (id) =>
    request(`/timetables/${id}/submit-for-approval`, { method: 'POST' }),
  approveTimetable: (id) =>
    request(`/timetables/${id}/approve`, { method: 'POST' }),
  publishTimetable: (id) =>
    request(`/timetables/${id}/publish`, { method: 'POST' }),
  rejectTimetable: (id, rejectionReason) =>
    request(`/timetables/${id}/reject`, { method: 'POST', body: JSON.stringify({ rejectionReason }) }),
  getTimetableWorkloadReport: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/reports/workload${q ? '?' + q : ''}`);
  },
  getTimetableRoomUtilization: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/reports/room-utilization${q ? '?' + q : ''}`);
  },
  getStudentTimetable: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/view/student${q ? '?' + q : ''}`);
  },
  getFacultyTimetable: (facultyName) => {
    const q = new URLSearchParams({ facultyName }).toString();
    return request(`/timetables/view/faculty?${q}`);
  },
  getTimetableDashboardStats: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/dashboard-stats${q ? '?' + q : ''}`);
  },
  getTimetableSections: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/sections${q ? '?' + q : ''}`);
  },
  createTimetableSection: (data) =>
    request('/timetables/sections', { method: 'POST', body: JSON.stringify(data) }),
  updateTimetableSection: (id, data) =>
    request(`/timetables/sections/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTimetableSection: (id) =>
    request(`/timetables/sections/${id}`, { method: 'DELETE' }),
  getTimetableBranches: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/timetables/branches${q ? '?' + q : ''}`);
  },
  createTimetableBranch: (data) =>
    request('/timetables/branches', { method: 'POST', body: JSON.stringify(data) }),
  getTimetableAcademicYears: () => request('/timetables/academic-years'),
  createTimetableAcademicYear: (data) =>
    request('/timetables/academic-years', { method: 'POST', body: JSON.stringify(data) }),
  getTimetableSemesters: () => request('/timetables/semesters'),
  createTimetableSemester: (data) =>
    request('/timetables/semesters', { method: 'POST', body: JSON.stringify(data) }),
  createTimetableSubject: (data) =>
    request('/timetables/subjects', { method: 'POST', body: JSON.stringify(data) }),
  toggleLockTimetableEntry: (timetableId, entryId) =>
    request(`/timetables/${timetableId}/entries/${entryId}/lock`, { method: 'PATCH' }),
  regenerateUnlockedTimetable: (id) =>
    request(`/timetables/${id}/regenerate-unlocked`, { method: 'POST' }),

  // 36. Governing Body & Management Portal Operations
  getManagementOverview: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/management/overview${q ? '?' + q : ''}`);
  },
  getManagementActionCenter: () => request('/management/action-center'),
  getManagementInsights: () => request('/management/executive-insights'),
  getManagementDepartments: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/management/departments${q ? '?' + q : ''}`);
  },
  getManagementFinance: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/management/finance${q ? '?' + q : ''}`);
  },
  getManagementPlacements: () => request('/management/placements'),
  getManagementApprovals: () => request('/management/approvals'),
  createManagementProposal: (data) =>
    request('/management/approvals', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  decideManagementApproval: (id, action, comments = '') =>
    request(`/management/approvals/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, comments }),
    }),
  getManagementStrategyTargets: () => request('/management/strategy-targets'),
  getManagementBoardMeetings: () => request('/management/board-meetings'),
  getManagementAccreditationEvidence: () => request('/management/accreditation-evidence'),
  getManagementCapitalProjects: () => request('/management/capital-projects'),
  getManagementCorrectiveActions: () => request('/management/corrective-actions'),
  resolveManagementCorrectiveAction: (id, data) =>
    request(`/management/corrective-actions/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getManagementIntegrationHealth: () => request('/management/integration-health'),
  getManagementGovernance: () => request('/management/governance'),
  getManagementExceptions: () => request('/management/exceptions'),
  getManagementAuditTrail: (search = '') => {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    return request(`/management/audit-trail${q}`);
  },
  logManagementActivity: (action, details = '') =>
    request('/management/audit-trail/log', {
      method: 'POST',
      body: JSON.stringify({ action, details }),
    }),

  // 37. Principal / Director Command Center Operations
  getPrincipalOverview: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/principal/overview${q ? '?' + q : ''}`);
  },
  getPrincipalAcademicAnalytics: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/principal/academic-analytics${q ? '?' + q : ''}`);
  },
  getPrincipalLeaves: () => request('/principal/leaves'),
  decidePrincipalLeave: (id, action, remarks = '') =>
    request(`/principal/leaves/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, remarks }),
    }),
  getPrincipalCirculars: () => request('/principal/circulars'),
  createPrincipalCircular: (payload) =>
    request('/principal/circulars', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  decidePrincipalCircular: (id, action, remarks = '') =>
    request(`/principal/circulars/${id}/clearance`, {
      method: 'POST',
      body: JSON.stringify({ action, remarks }),
    }),

  // 38. Admin & Institutional Command Center Operations
  getAdminMetrics: () => request('/admin/metrics'),
  getAdminDiagnostics: () => request('/admin/diagnostics'),
  getAdminSecurityAlerts: () => request('/admin/security-alerts'),
  getAdminAuditLogs: (search = '') =>
    request(`/admin/audit-logs${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createAdminAuditLog: (payload) =>
    request('/admin/audit-logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminUsers: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/users${q ? '?' + q : ''}`);
  },
  updateAdminUserStatus: (id, isActive) =>
    request(`/admin/users/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ isActive }),
    }),
  updateAdminUserRole: (id, role, department) =>
    request(`/admin/users/${id}/role`, {
      method: 'POST',
      body: JSON.stringify({ role, department }),
    }),
  resetAdminUserPassword: (id) =>
    request(`/admin/users/${id}/reset-password`, {
      method: 'POST',
    }),
  createAdminUserAccount: (payload) =>
    request('/admin/users/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminStaff: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/staff${q ? '?' + q : ''}`);
  },
  saveAdminStaff: (payload) =>
    request('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminStaff: (id, payload) =>
    request(`/admin/staff/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAdminStaff: (id) =>
    request(`/admin/staff/${id}`, {
      method: 'DELETE',
    }),
  getAdminBackups: () => request('/admin/backups'),
  triggerAdminBackup: () =>
    request('/admin/backups/create', {
      method: 'POST',
    }),
  saveAdminSettings: (payload) =>
    request('/admin/settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminSettings: (category = '') =>
    request(`/admin/settings${category ? `?category=${encodeURIComponent(category)}` : ''}`),
  getAdminRbacPermissions: () => request('/admin/rbac/permissions'),
  getAdminFaculty: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/faculty${q ? '?' + q : ''}`);
  },
  createAdminFaculty: (payload) =>
    request('/admin/faculty', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminFaculty: (id, payload) =>
    request(`/admin/faculty/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAdminFaculty: (id) =>
    request(`/admin/faculty/${id}`, {
      method: 'DELETE',
    }),
  getAdminHods: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/hods${q ? '?' + q : ''}`);
  },
  createAdminHod: (payload) =>
    request('/admin/hods', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminHod: (id, payload) =>
    request(`/admin/hods/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAdminHod: (id) =>
    request(`/admin/hods/${id}`, {
      method: 'DELETE',
    }),
  getAdminMarkingSchemes: () => request('/admin/marking-schemes'),
  updateAdminMarkingScheme: (id, payload) =>
    request(`/admin/marking-schemes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // College Administration ERP Endpoints
  // 1. Governance & Institutional Management
  getAdminGovernanceMeetings: (academicYear) =>
    request(`/admin/governance/meetings${academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : ''}`),
  createAdminGovernanceMeeting: (payload) =>
    request('/admin/governance/meetings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminGovernanceResolutions: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/governance/resolutions${q ? '?' + q : ''}`);
  },
  createAdminGovernanceResolution: (payload) =>
    request('/admin/governance/resolutions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminGovernanceCirculars: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/governance/circulars${q ? '?' + q : ''}`);
  },
  publishAdminGovernanceCircular: (payload) =>
    request('/admin/governance/circulars', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminGovernanceActionItems: (status) =>
    request(`/admin/governance/action-items${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  updateAdminGovernanceActionItem: (id, payload) =>
    request(`/admin/governance/action-items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // 2. Human Resources & Workforce
  getAdminHrEmployees: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/hr/employees${q ? '?' + q : ''}`);
  },
  getAdminHrLeaves: (status) =>
    request(`/admin/hr/leaves${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  decideAdminHrLeave: (id, payload) =>
    request(`/admin/hr/leaves/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminHrRecruitments: () =>
    request('/admin/hr/recruitments'),
  createAdminHrRecruitment: (payload) =>
    request('/admin/hr/recruitments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 3. Finance & Procurement
  getAdminFinanceBudgets: (academicYear) =>
    request(`/admin/finance/budgets${academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : ''}`),
  getAdminFinancePurchaseRequisitions: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/finance/purchase-requisitions${q ? '?' + q : ''}`);
  },
  createAdminFinancePurchaseRequisition: (payload) =>
    request('/admin/finance/purchase-requisitions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  decideAdminFinancePurchaseRequisition: (id, payload) =>
    request(`/admin/finance/purchase-requisitions/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminFinanceVendors: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/finance/vendors${q ? '?' + q : ''}`);
  },
  getAdminFinanceInvoices: (status) =>
    request(`/admin/finance/invoices${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  verifyAdminFinanceInvoice: (id, payload) =>
    request(`/admin/finance/invoices/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 4. Campus Facilities & Operations
  getAdminFacilitiesInventory: () =>
    request('/admin/facilities/inventory'),
  getAdminFacilitiesWorkOrders: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/facilities/work-orders${q ? '?' + q : ''}`);
  },
  createAdminFacilitiesWorkOrder: (payload) =>
    request('/admin/facilities/work-orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminFacilitiesWorkOrder: (id, payload) =>
    request(`/admin/facilities/work-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getAdminFacilitiesPreventiveMaintenance: () =>
    request('/admin/facilities/preventive-maintenance'),
  getAdminFacilitiesSafetyInspections: () =>
    request('/admin/facilities/safety-inspections'),

  // 5. Statutory Compliance & Risk Management (CAPA)
  getAdminComplianceRegister: (status) =>
    request(`/admin/compliance/register${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  updateAdminComplianceItem: (id, payload) =>
    request(`/admin/compliance/register/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getAdminComplianceRisks: (severity) =>
    request(`/admin/compliance/risks${severity ? `?severity=${encodeURIComponent(severity)}` : ''}`),
  getAdminComplianceCorrectiveActions: (status) =>
    request(`/admin/compliance/corrective-actions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  updateAdminComplianceCorrectiveAction: (id, payload) =>
    request(`/admin/compliance/corrective-actions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // 6. Official Records & Document Management
  getAdminOfficialDocuments: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admin/documents/vault${q ? '?' + q : ''}`);
  },
  registerAdminOfficialDocument: (payload) =>
    request('/admin/documents/vault', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  // 28. Enterprise Academic Reports
  getReportFilters: () => request('/reports/filters'),
  getAttendanceReport: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    return request(`/reports/attendance${q ? '?' + q : ''}`);
  },
  getCgpaReport: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    return request(`/reports/cgpa${q ? '?' + q : ''}`);
  },
  getSgpaReport: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    return request(`/reports/sgpa${q ? '?' + q : ''}`);
  },
  getDocumentReport: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    return request(`/reports/documents${q ? '?' + q : ''}`);
  },
  getFeesReport: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    return request(`/reports/fees${q ? '?' + q : ''}`);
  },
  downloadReportExcel: async (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    const url = `${API_BASE_URL}/reports/export?${q}`;
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('collegeflow_token') : null;
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      throw new Error(`Export failed with HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `ApnaCampus_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(downloadUrl);
  },

  // 29. Faculty Multi-Class & Scoped Students
  getFacultyClasses: () => request('/faculty/classes'),
  getFacultyScopedStudents: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([_, v]) => v !== undefined && v !== '')).toString();
    return request(`/faculty/students${q ? '?' + q : ''}`);
  },

  // 30. Anonymous Student Complaints & Grievance System
  getComplaintOptions: () => request('/complaints/options'),
  submitAnonymousComplaint: (payload) =>
    request('/complaints/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  trackAnonymousComplaint: (trackingId) => request(`/complaints/track/${encodeURIComponent(trackingId)}`),
  getFacultyComplaints: (status = 'ALL') =>
    request(`/complaints/faculty${status && status !== 'ALL' ? '?status=' + status : ''}`),
  getFacultyComplaintById: (id) => request(`/complaints/faculty/${id}`),
  submitFacultyComplaintResponse: (id, payload) =>
    request(`/complaints/faculty/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFacultyComplaintStatus: (id, payload) =>
    request(`/complaints/faculty/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getHodComplaints: (filters = {}) => {
    const q = new URLSearchParams(Object.entries(filters).filter(([_, v]) => v !== undefined && v !== '' && v !== 'ALL')).toString();
    return request(`/complaints/hod${q ? '?' + q : ''}`);
  },
  getHodComplaintAnalytics: (deptCode = 'CSE') =>
    request(`/complaints/hod/analytics?deptCode=${deptCode}`),
  reviewHodComplaint: (id, payload) =>
    request(`/complaints/hod/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 31. Faculty-to-Student Notification System
  getNotificationMetadata: () => request('/notifications/metadata'),
  getFacultyNotifications: () => request('/notifications/faculty'),
  previewNotificationRecipients: (target) =>
    request('/notifications/faculty/preview-recipients', {
      method: 'POST',
      body: JSON.stringify(target),
    }),
  createFacultyNotification: (payload) =>
    request('/notifications/faculty', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelFacultyNotification: (id) =>
    request(`/notifications/faculty/${id}`, {
      method: 'DELETE',
    }),
  // 32. Internship Cell & Automatic ID Card Generation
  getInternshipStats: () => request('/internship/stats'),
  getInternshipStudents: (params = {}) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== '' && v !== 'ALL')
    ).toString();
    return request(`/internship/students${q ? '?' + q : ''}`);
  },
  getInternshipStudent: (registrationNo) =>
    request(`/internship/students/${encodeURIComponent(registrationNo)}`),
  getInternshipIdCards: (params = {}) => {
    const q = new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== '' && v !== 'ALL')
    ).toString();
    return request(`/internship/id-cards${q ? '?' + q : ''}`);
  },
  getInternshipIdCardById: (id) => request(`/internship/id-cards/${encodeURIComponent(id)}`),
  previewInternshipIdCard: (payload) =>
    request('/internship/id-cards/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  issueInternshipIdCard: (payload) =>
    request('/internship/id-cards', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reissueInternshipIdCard: (id, payload) =>
    request(`/internship/id-cards/${encodeURIComponent(id)}/reissue`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  renewInternshipIdCard: (id, payload) =>
    request(`/internship/id-cards/${encodeURIComponent(id)}/renew`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  revokeInternshipIdCard: (id, payload) =>
    request(`/internship/id-cards/${encodeURIComponent(id)}/revoke`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyInternshipIdCard: (token) =>
    request(`/internship/id-cards/verify/${encodeURIComponent(token)}`),
  downloadInternshipIdCardPdf: async (id, filename = 'Internship_ID_Card.pdf') => {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('collegeflow_token') : null;
    const url = `${API_BASE_URL}/internship/id-cards/${encodeURIComponent(id)}/pdf`;
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      throw new Error(`Failed to download ID Card PDF (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
    return true;
  },

  // ── 25. Bonafide Certificate Management System ──
  getBonafideStats: () => request('/bonafide/stats'),
  getMyBonafideApplications: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/bonafide/my${q ? '?' + q : ''}`);
  },
  getBonafideReviewQueue: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/bonafide/queue${q ? '?' + q : ''}`);
  },
  getBonafideApplicationById: (id) =>
    request(`/bonafide/${encodeURIComponent(id)}`),
  createBonafideApplication: (payload) =>
    request('/bonafide', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBonafideDraft: (id, payload) =>
    request(`/bonafide/${encodeURIComponent(id)}/draft`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  resubmitBonafideApplication: (id, payload) =>
    request(`/bonafide/${encodeURIComponent(id)}/resubmit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  withdrawBonafideApplication: (id, payload) =>
    request(`/bonafide/${encodeURIComponent(id)}/withdraw`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reviewBonafideApplication: (id, payload) =>
    request(`/bonafide/${encodeURIComponent(id)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBonafideFeeStructures: () => request('/bonafide/fee-structures'),
  verifyBonafideCertificate: (token) =>
    request(`/bonafide/verify/${encodeURIComponent(token)}`),
  downloadBonafideCertificatePdf: async (id, filename = 'Bonafide_Certificate.pdf') => {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('collegeflow_token') : null;
    const url = `${API_BASE_URL}/bonafide/${encodeURIComponent(id)}/certificate`;
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      const errJson = await response.json().catch(() => null);
      throw new Error(errJson?.message || `Failed to download certificate PDF (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
    return true;
  },
  previewBonafidePdf: async (id, filename = 'Bonafide_Draft_Preview.pdf') => {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('collegeflow_token') : null;
    const url = `${API_BASE_URL}/bonafide/${encodeURIComponent(id)}/preview`;
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      const errJson = await response.json().catch(() => null);
      throw new Error(errJson?.message || `Failed to preview certificate PDF (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    window.open(blobUrl, '_blank');
    return true;
  },

  // Central Role-Based Notification Engine APIs
  getMyNotifications: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/notifications${q ? `?${q}` : ''}`);
  },
  getNotificationSummary: () => request('/notifications/summary'),
  getUnreadNotificationsCount: () => request('/notifications/unread-count'),
  markNotificationRead: (id) =>
    request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  acknowledgeNotification: (id) =>
    request(`/notifications/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' }),
  togglePinNotification: (id, isPinned) =>
    request(`/notifications/${encodeURIComponent(id)}/pin`, { method: 'POST', body: JSON.stringify({ isPinned }) }),
  getNotificationAnalytics: (id) =>
    request(`/notifications/${encodeURIComponent(id)}/analytics`),
  estimateNotificationRecipients: (target) =>
    request('/notifications/estimate-recipients', { method: 'POST', body: JSON.stringify(target) }),
  publishInstitutionalNotice: (payload) =>
    request('/notifications/publish', { method: 'POST', body: JSON.stringify(payload) }),
  withdrawNotification: (id) =>
    request(`/notifications/${encodeURIComponent(id)}/withdraw`, { method: 'POST' }),
  markAllNotificationsRead: (filter = {}) =>
    request('/notifications/mark-all-read', { method: 'POST', body: JSON.stringify(filter) }),
  clearReadNotifications: () => request('/notifications/clear-read', { method: 'POST' }),
  getNotificationPreferences: () => request('/notifications/preferences'),
  updateNotificationPreferences: (prefs) =>
    request('/notifications/preferences', { method: 'PUT', body: JSON.stringify(prefs) }),
  dispatchNotification: (payload) =>
    request('/notifications/dispatch', { method: 'POST', body: JSON.stringify(payload) }),


  // 32. Principal & Director Command Center
  getPrincipalOverview: (academicYear) =>
    request(`/principal/overview${academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : ''}`),
  getPrincipalAcademicAnalytics: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/principal/academic-analytics${q ? `?${q}` : ''}`);
  },
  getPrincipalLeaves: () => request('/principal/leaves'),
  decidePrincipalLeave: (id, action, remarks) =>
    request(`/principal/leaves/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, remarks }),
    }),
  getPrincipalCirculars: () => request('/principal/circulars'),
  createPrincipalCircular: (data) =>
    request('/principal/circulars', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  decidePrincipalCircular: (id, action, remarks) =>
    request(`/principal/circulars/${id}/clearance`, {
      method: 'POST',
      body: JSON.stringify({ action, remarks }),
    }),

  // 33. Smart Admission & Student Lifecycle Management
  getAdmissionStats: () => request('/admission/stats'),
  getEligibilityRules: () => request('/admission/rules'),
  getApplicants: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/admission/applicants${q ? '?' + q : ''}`);
  },
  getApplicantById: (id) => request(`/admission/applicants/${encodeURIComponent(id)}`),
  saveAdmissionDraft: (data) =>
    request('/admission/applicants/draft', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createApplicant: (data) =>
    request('/admission/applicants', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  verifyApplicantDocument: (applicantId, docId, status, remarks = '') =>
    request(`/admission/applicants/${encodeURIComponent(applicantId)}/documents/${encodeURIComponent(docId)}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, remarks }),
    }),
  updateApplicantStatus: (applicantId, status, reason = '') =>
    request(`/admission/applicants/${encodeURIComponent(applicantId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),
  verifyApplicantFee: (applicantId, feeData) =>
    request(`/admission/applicants/${encodeURIComponent(applicantId)}/fees/verify`, {
      method: 'POST',
      body: JSON.stringify(feeData),
    }),
  rejectApplicant: (applicantId, reason = 'Criteria not met') =>
    request(`/admission/applicants/${encodeURIComponent(applicantId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  approveAndEnrollApplicant: (applicantId) =>
    request(`/admission/applicants/${encodeURIComponent(applicantId)}/approve`, {
      method: 'POST',
    }),

  // Calendar Notes & Reminder Management
  getCalendarNotes: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/calendar-notes${query ? '?' + query : ''}`);
  },
  getPendingCalendarReminders: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/calendar-notes/pending-reminders${query ? '?' + query : ''}`);
  },
  createCalendarNote: (data) =>
    request('/calendar-notes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCalendarNote: (id, data) =>
    request(`/calendar-notes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  submitCalendarNote: (id) =>
    request(`/calendar-notes/${encodeURIComponent(id)}/submit`, {
      method: 'PATCH',
    }),
  deleteCalendarNote: (id) =>
    request(`/calendar-notes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // 17. Campus Gate Security Operations
  scanSecurityPass: (payload) =>
    request('/security/scan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordSecurityExit: (payload) =>
    request('/security/movement/exit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordSecurityEntry: (payload) =>
    request('/security/movement/entry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSecurityOverviewStats: () => request('/security/overview-stats'),
  getSecurityApprovedPasses: (params = {}) => {
    const q = new URLSearchParams();
    if (params.date) q.append('date', params.date);
    if (params.hostel) q.append('hostel', params.hostel);
    if (params.status) q.append('status', params.status);
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/security/passes/approved${qs ? '?' + qs : ''}`);
  },
  getSecurityMovementsHistory: (params = {}) => {
    const q = new URLSearchParams();
    if (params.direction) q.append('direction', params.direction);
    if (params.search) q.append('search', params.search);
    const qs = q.toString();
    return request(`/security/movements/history${qs ? '?' + qs : ''}`);
  },
  verifySecurityVisitorCode: (code) =>
    request('/security/visitors/verify-code', {
      method: 'POST',
      body: JSON.stringify({ verificationCode: code }),
    }),
  registerSecurityWalkInVisitor: (payload) =>
    request('/security/visitors/walk-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkInSecurityVisitor: (id, badgeNumber) =>
    request(`/security/visitors/${id}/checkin`, {
      method: 'PATCH',
      body: JSON.stringify({ badgeNumber }),
    }),
  checkOutSecurityVisitor: (id) =>
    request(`/security/visitors/${id}/checkout`, {
      method: 'PATCH',
    }),
  studentApproveSecurityVisitor: (id) =>
    request(`/security/visitors/${id}/student-approve`, {
      method: 'PATCH',
    }),
  studentRejectSecurityVisitor: (id, remarks) =>
    request(`/security/visitors/${id}/student-reject`, {
      method: 'PATCH',
      body: JSON.stringify({ remarks }),
    }),
  getSecurityVisitors: () => request('/security/visitors'),
  getSecurityIncidents: () => request('/security/incidents'),
  reportSecurityIncident: (payload) =>
    request('/security/incidents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  syncSecurityOfflineQueue: (movements) =>
    request('/security/sync-offline-queue', {
      method: 'POST',
      body: JSON.stringify({ movements }),
    }),
  generateDynamicQr: (payload = {}) =>
    request('/security/qr/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyDynamicQr: (payload) =>
    request('/security/qr/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitStudentMovementRequest: (payload) =>
    request('/security/movement/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMyStudentMovementRequests: () => request('/security/movement/my-requests'),
  getPendingWardenMovementRequests: () => request('/security/movement/pending-warden'),
  approveStudentMovementRequest: (id, remarks) =>
    request(`/security/movement/${id}/approve`, {
      method: 'PATCH',
      body: JSON.stringify({ remarks }),
    }),
  rejectStudentMovementRequest: (id, remarks) =>
    request(`/security/movement/${id}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ remarks }),
    }),
  getSecurityOverdueReturns: () => request('/security/overdue-returns'),
  resolveSecurityOverdueReturn: (id, payload) =>
    request(`/security/overdue-returns/${id}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify(typeof payload === 'string' ? { notes: payload } : payload),
    }),
  escalateSecurityOverdueReturn: (id, channel) =>
    request(`/security/overdue-returns/${id}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),
  getSecurityCheckpoints: () => request('/security/checkpoints'),
  inviteSecurityVisitor: (payload) =>
    request('/security/visitors/invite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  acknowledgeShiftHandover: (payload) =>
    request('/security/shift-handover/acknowledge', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSecurityAdminAnalytics: (hostel) =>
    request(`/security/admin/analytics${hostel ? '?hostel=' + encodeURIComponent(hostel) : ''}`),
  getDailySecurityReport: (date, hostel) => {
    const params = new URLSearchParams();
    if (date) params.append('date', date);
    if (hostel) params.append('hostel', hostel);
    const q = params.toString();
    return request(`/security/reports/daily${q ? '?' + q : ''}`);
  },
  getSecurityAuditTrail: (params = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.append('search', params.search);
    if (params.action) q.append('action', params.action);
    if (params.role) q.append('role', params.role);
    if (params.limit) q.append('limit', params.limit);
    if (params.page) q.append('page', params.page);
    const qs = q.toString();
    return request(`/security/audit-trail${qs ? '?' + qs : ''}`);
  },
  correctSecurityRecord: (payload) =>
    request('/security/audit/correct-record', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Smart Infrastructure & Facility Management (Module 1 - PS-01)
  getFacilitiesSummary: () => request('/facilities/summary'),
  getBuildings: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/facilities/buildings${q ? '?' + q : ''}`);
  },
  createBuilding: (payload) =>
    request('/facilities/buildings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBuilding: (id, payload) =>
    request(`/facilities/buildings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteBuilding: (id) =>
    request(`/facilities/buildings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getFacilityRooms: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/facilities/rooms${q ? '?' + q : ''}`);
  },
  createFacilityRoom: (payload) =>
    request('/facilities/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFacilityRoom: (id, payload) =>
    request(`/facilities/rooms/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteFacilityRoom: (id) =>
    request(`/facilities/rooms/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getFacilityInspections: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/facilities/inspections${q ? '?' + q : ''}`);
  },
  createFacilityInspection: (payload) =>
    request('/facilities/inspections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Unified Complaint & Maintenance Management (Module 2 - PS-01)
  getMaintenanceAnalytics: () => request('/maintenance/analytics'),
  getMaintenanceComplaints: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/maintenance/complaints${q ? '?' + q : ''}`);
  },
  getMaintenanceComplaint: (id) =>
    request(`/maintenance/complaints/${encodeURIComponent(id)}`),
  createMaintenanceComplaint: (payload) =>
    request('/maintenance/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMaintenanceComplaint: (id, payload) =>
    request(`/maintenance/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getPreventiveSchedules: () => request('/maintenance/preventive'),
  createPreventiveSchedule: (payload) =>
    request('/maintenance/preventive', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePreventiveSchedule: (id, payload) =>
    request(`/maintenance/preventive/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deletePreventiveSchedule: (id) =>
    request(`/maintenance/preventive/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getSafetyInspectionsList: () => request('/maintenance/safety'),
  createSafetyInspectionRecord: (payload) =>
    request('/maintenance/safety', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteSafetyInspectionRecord: (id) =>
    request(`/maintenance/safety/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};


export { feesApi } from './feesApi.js';
export { notesApi } from './notesApi.js';
export { facultyApi } from './facultyApi.js';
export { hodApi } from './hodApi.js';
export default api;
