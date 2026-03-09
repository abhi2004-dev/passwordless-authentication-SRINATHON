console.log("register.js loaded");

function base64UrlToUint8Array(base64Url) {
  const padding = '='.repeat((4 - base64Url.length % 4) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArrayToBase64Url(uint8Array) {
  const base64 = window.btoa(String.fromCharCode(...uint8Array));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

document.addEventListener('DOMContentLoaded', () => {
  const registrationForm = document.getElementById('registration-form');
  const messageElement = document.getElementById('message');
  registrationForm.addEventListener('submit', handleRegistration);

  function showMessage(msg, isError = false) {
    if (messageElement) {
      messageElement.textContent = msg;
      messageElement.style.color = isError ? '#dc3545' : '#1e7e34';
      messageElement.style.display = 'block';
    } else {
      alert(msg);
    }
  }

  async function handleRegistration(e) {
    e.preventDefault();
    showMessage("Starting registration...", false);
    const username = document.getElementById('username-register').value;
    const deviceName = document.getElementById('devicename-register').value;
    if (!username || !deviceName) {
      showMessage("Username and Device Name are required.", true);
      return;
    }
    try {
      const response = await fetch('/register/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, deviceName })
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || `Server returned status: ${response.status}`);
      }
      const publicKey = await response.json();
      publicKey.challenge = base64UrlToUint8Array(publicKey.challenge);
      publicKey.user.id = base64UrlToUint8Array(publicKey.user.id);

      const credential = await navigator.credentials.create({ publicKey });
      console.log("CREDENTIAL OBJECT:", credential);
      if (!credential || !credential.rawId) {
        showMessage("Registration failed: No credential ID received (Prompt canceled or failed).", true);
        return;
      }
      const attestationResponse = {
        username,
        deviceName,
        cred: {
          id: uint8ArrayToBase64Url(new Uint8Array(credential.rawId)),
          rawId: uint8ArrayToBase64Url(new Uint8Array(credential.rawId)),
          type: credential.type,
          response: {
            attestationObject: uint8ArrayToBase64Url(new Uint8Array(credential.response.attestationObject)),
            clientDataJSON: uint8ArrayToBase64Url(new Uint8Array(credential.response.clientDataJSON)),
          },
        }
      };
      console.log("Sending this to backend for verification:", attestationResponse);
      const verifyResponse = await fetch('/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attestationResponse)
      });
      const verifyData = await verifyResponse.json();
      if (verifyResponse.ok) {
        showMessage(`Registration successful! Redirecting to Login...`, false);
        setTimeout(() => window.location.href = '/login.html', 2000);
      } else {
        throw new Error(verifyData.message || 'Server verification failed.');
      }
    } catch (error) {
      console.error("Registration error:", error);
      showMessage(`Registration failed: ${error.message}`, true);
    }
  }
});
