import { create } from "zustand";

/**
 * Global app state (current user and course list). Course objects use the
 * shape returned by the API: id, user_id, title, description, created_at.
 */
export const useAppStore = create((set) => ({
  // User
  user: null,
  setUser: (user) => set({ user }),

  // Courses
  courses: [],
  setCourses: (courses) => set({ courses }),
  addCourse: (course) => set((state) => ({ courses: [course, ...state.courses] })),
  removeCourse: (id) => set((state) => ({ courses: state.courses.filter((c) => c.id !== id) })),
  updateCourse: (id, data) =>
    set((state) => ({
      courses: state.courses.map((c) => (c.id === id ? { ...c, ...data } : c)),
    })),

  // Active course
  activeCourse: null,
  setActiveCourse: (course) => set({ activeCourse: course }),

  // UI state
  sidebarOpen: true,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
}));
