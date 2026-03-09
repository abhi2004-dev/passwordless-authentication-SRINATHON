// Functionality relies on the login page setting 'currentUsername' in localStorage.
const LOGGED_IN_USERNAME = localStorage.getItem('currentUsername');

// --- GLOBAL TIMER SETUP ---
const INACTIVITY_TIMEOUT = 10 * 1000; // 10 seconds for the hackathon demo
let logoutTimer = null; 
// --------------------------

// Function that forces logout (GLOBAL)
function forceLogout() {
    clearTimeout(logoutTimer);
    localStorage.removeItem('currentUsername'); 
    alert("Session expired due to temporary access timeout. Please log in again.");
    window.location.href = '/login.html';
}

// Function to reset the timer (Called by activity listeners)
function resetLogoutTimer() {
    clearTimeout(logoutTimer);
    
    // CRITICAL: Only restart the timer if the temporary area is visible (meaning the session is temporary)
    if (document.getElementById('registerArea') && document.getElementById('registerArea').style.display === 'block') {
        logoutTimer = setTimeout(forceLogout, INACTIVITY_TIMEOUT);
    }
}
// ----------------------------------------------------


(() => {
  let challengeId = null;
  let currentDeviceId = null;

  const el = id => document.getElementById(id);
  const showModal = (m, show=true) => {
    m.classList.toggle('show', show);
    m.setAttribute('aria-hidden', !show);
  };
  
  // Elements for messaging
  const homeMsgEl = el('homeMsg') || el('message'); 

  function showMessage(msg, isError = false) {
    if (homeMsgEl) {
        homeMsgEl.textContent = msg;
        homeMsgEl.style.color = isError ? '#dc3545' : '#1e7e34';
        homeMsgEl.style.display = 'block';
    } else {
        console.error(msg);
    }
  }

  function escapeHtml(s='') {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  async function fetchUser() {
    // 1. CRITICAL CHECK: Redirect if identity is lost.
    if (!LOGGED_IN_USERNAME) {
        showMessage('Session lost. Redirecting to login.', true);
        setTimeout(() => window.location.href = '/login.html', 1500);
        return;
    }

    el('username').textContent = LOGGED_IN_USERNAME;
    el('profileName').textContent = LOGGED_IN_USERNAME; 

    try {
      // 3. CRITICAL FIX APPLIED: Removed the leading '/' from the fetch path to fix 404 error
      const res = await fetch(`profile?username=${LOGGED_IN_USERNAME}`, { 
          method: 'GET',
          credentials: 'same-origin' 
      });
      
      if (!res.ok) {
          throw new Error(`Could not fetch profile. Status: ${res.status}`);
      }
      
      const data = await res.json();
      renderUser(data);
      
    } catch (err) {
      console.error(err);
      showMessage(`Error loading profile data: ${err.message}.`, true);
    }
  }

  function renderUser(data) {
    el('username').textContent = data.username || LOGGED_IN_USERNAME;
    el('profileName').textContent = data.username || LOGGED_IN_USERNAME;
    
    // Render the device list
    const ul = el('deviceList');
    ul.innerHTML = '';
    data.devices.forEach(d => {
      const li = document.createElement('li');
      li.className = 'device-item';
      li.innerHTML = `
        <div style="display:flex; flex-direction:column;">
          <strong>${escapeHtml(d.deviceName || d.id)}</strong>
          <span class="muted small">Last Seen: ${new Date(d.lastSeen || Date.now()).toLocaleString()}</span>
        </div>
        <div class="row">
          ${d.registered ? '<span class="badge perm">Permanent</span>' : '<span class="badge temp">Temporary</span>'}
        </div>
      `;
      ul.appendChild(li);
    });
    
    // Show/Hide the 'Register this device' button
    const registerAreaEl = el('registerArea');
    if (registerAreaEl) {
        if (data.isTemporaryDevice) {
          registerAreaEl.style.display = 'block';
          
          // CRITICAL: START TIMER FOR TEMPORARY SESSIONS
          resetLogoutTimer(); 
          showMessage("Temporary session active (10s timeout). Register this device soon!", false);

        } else {
          registerAreaEl.style.display = 'none';
          
          // CRITICAL: Ensure timer is STOPPED for permanent sessions
          clearTimeout(logoutTimer);
          showMessage(''); 
        }
    }
  }

  // registration flow (Simulated)
  async function startRegister() {
    showMessage('Register Device flow started (Simulation).', false);
  }
  
  // UI wiring
  document.addEventListener('DOMContentLoaded', async () => {
    await fetchUser();

    // Attach listeners to reset the timer on activity
    window.addEventListener('mousemove', resetLogoutTimer);
    window.addEventListener('keypress', resetLogoutTimer);
    window.addEventListener('scroll', resetLogoutTimer);
    
    el('profileBtn').addEventListener('click', () => showModal(el('profileModal'), true));
    el('closeProfile').addEventListener('click', () => showModal(el('profileModal'), false));
    el('startRegisterBtn').addEventListener('click', startRegister); 
    
    // LOGOUT FUNCTION FIX: Ensure immediate redirect after clearing local storage
    el('logoutBtn').addEventListener('click', async () => {
        clearTimeout(logoutTimer); // Stop timer on manual logout
        localStorage.removeItem('currentUsername'); 
        
        await fetch('/logout', { method: 'POST' }).catch((e)=>{
            console.warn("Logout server call failed, but proceeding with redirect.");
        });
        
        window.location.href = '/login.html';
    });
  });
})();