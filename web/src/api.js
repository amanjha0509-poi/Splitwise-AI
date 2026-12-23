import axios from 'axios';

const API = axios.create({
  baseURL: "https://splitwise-ai-qk87.onrender.com/api",
});

// Automatically attach the JWT token to every request
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default API;
