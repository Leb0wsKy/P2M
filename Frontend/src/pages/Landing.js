import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './Landing.css';

function Landing() {
  const navigate = useNavigate();
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    name: '',
    confirmPassword: ''
  });

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    // For demo purposes, directly navigate to dashboard
    navigate('/dashboard');
  };

  const toggleMode = () => {
    setIsLogin(!isLogin);
    setFormData({
      email: '',
      password: '',
      name: '',
      confirmPassword: ''
    });
  };

  return (
    <div className="landing-container">
      <div className="landing-left">
        <div className="auth-card">
          <div className="auth-header">
            <h1>4G/LTE Network Monitor</h1>
            <p className="auth-subtitle">
              {isLogin ? 'Welcome back!' : 'Create your account'}
            </p>
          </div>

          <div className="auth-toggle">
            <button
              className={`toggle-btn ${isLogin ? 'active' : ''}`}
              onClick={() => setIsLogin(true)}
            >
              Login
            </button>
            <button
              className={`toggle-btn ${!isLogin ? 'active' : ''}`}
              onClick={() => setIsLogin(false)}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {!isLogin && (
              <div className="form-group">
                <label htmlFor="name">Full Name</label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder="Enter your full name"
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="email">Email Address</label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                placeholder="Enter your email"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Password</label>
              <input
                type="password"
                id="password"
                name="password"
                value={formData.password}
                onChange={handleInputChange}
                placeholder="Enter your password"
                required
              />
            </div>

            {!isLogin && (
              <div className="form-group">
                <label htmlFor="confirmPassword">Confirm Password</label>
                <input
                  type="password"
                  id="confirmPassword"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleInputChange}
                  placeholder="Confirm your password"
                  required
                />
              </div>
            )}

            {isLogin && (
              <div className="form-extras">
                <label className="remember-me">
                  <input type="checkbox" />
                  <span>Remember me</span>
                </label>
                <a href="#" className="forgot-password">Forgot password?</a>
              </div>
            )}

            <button type="submit" className="submit-btn">
              {isLogin ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="auth-footer">
            <p>
              {isLogin ? "Don't have an account? " : "Already have an account? "}
              <button onClick={toggleMode} className="toggle-link">
                {isLogin ? 'Sign up' : 'Login'}
              </button>
            </p>
          </div>

          <div className="demo-notice">
            <div className="notice-icon">ℹ️</div>
            <p>Demo Mode: Enter any credentials to access the dashboard</p>
          </div>
        </div>
      </div>

      <div className="landing-right">
        <div className="hero-content">
          <div className="hero-badge">
            <span className="status-pulse"></span>
            Real-time Monitoring
          </div>
          
          <h2 className="hero-title">
            Monitor Your <span className="highlight">4G/LTE Network</span> in Real-Time
          </h2>
          
          <p className="hero-description">
            Advanced network analytics and monitoring dashboard for comprehensive 
            visibility into your LTE infrastructure. Track KPIs, manage cells, 
            analyze performance, and optimize your network with AI-powered insights.
          </p>

          <div className="features-grid">
            <div className="feature-item">
              <div className="feature-icon">�</div>
              <h3>Real-time KPIs</h3>
              <p>Monitor PRB utilization, throughput, and active users</p>
            </div>
            <div className="feature-item">
              <div className="feature-icon">📍</div>
              <h3>Cell Mapping</h3>
              <p>Visualize all network cells with status indicators</p>
            </div>
            <div className="feature-item">
              <div className="feature-icon">💬</div>
              <h3>AI Assistant</h3>
              <p>Get intelligent insights with RAG-powered chatbot</p>
            </div>
            <div className="feature-item">
              <div className="feature-icon">⚡</div>
              <h3>Rush Hour Analysis</h3>
              <p>Identify peak usage times and optimize capacity</p>
            </div>
            <div className="feature-item">
              <div className="feature-icon">⚙</div>
              <h3>Cell Management</h3>
              <p>Configure signal power, azimuth, and frequencies</p>
            </div>
            <div className="feature-item">
              <div className="feature-icon">⚠</div>
              <h3>Smart Alerts</h3>
              <p>Prioritized alerts for critical network issues</p>
            </div>
          </div>

          <div className="stats-row">
            <div className="stat-box">
              <div className="stat-number">1000+</div>
              <div className="stat-label">Network Cells</div>
            </div>
            <div className="stat-box">
              <div className="stat-number">24/7</div>
              <div className="stat-label">Monitoring</div>
            </div>
            <div className="stat-box">
              <div className="stat-number">99.9%</div>
              <div className="stat-label">Uptime</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Landing;
