// Helper to decode base64url to ArrayBuffer
function base64URLToBuffer(base64URL) {
    const base64 = base64URL.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64.padEnd(base64.length + padLength, '=');
    const binary = window.atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return buffer;
}

// Helper for ArrayBuffer to base64url
function bufferToBase64URL(uint8Array) {
    if (uint8Array instanceof ArrayBuffer) {
        uint8Array = new Uint8Array(uint8Array);
    }
    const base64 = window.btoa(String.fromCharCode(...uint8Array));
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// NOTE: Assuming login.html has an input with id='username-login' and a message element id='message'
const loginForm = document.getElementById('login-form');
const messageElement = document.getElementById('message');

function showMessage(msg, isError = false) {
    if (messageElement) {
        messageElement.textContent = msg;
        messageElement.style.color = isError ? '#dc3545' : '#1e7e34';
        messageElement.style.display = 'block';
    } else {
        console.log(`[Status] ${msg}`);
        if (isError) alert(`Login Failed: ${msg}`); 
    }
}


loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = document.getElementById('username-login').value;
    showMessage("Starting login...", false);

    try {
        const respChallenge = await fetch('/login/challenge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username }),
        });

        if (!respChallenge.ok) {
            const errData = await respChallenge.json().catch(() => ({}));
            throw new Error(errData.message || `Challenge fetch failed with status ${respChallenge.status}.`);
        }
        const options = await respChallenge.json();
        if (options.error) throw new Error(options.error);

        if (!options.challenge) throw new Error("Missing challenge in response");
        if (!options.allowCredentials || !options.allowCredentials.length) throw new Error("No allowed credentials provided");

        // Map data directly to the required publicKey object structure
        const publicKeyOptions = {
            challenge: base64URLToBuffer(options.challenge),
            rpId: options.rpId,
            userVerification: options.userVerification,
            timeout: options.timeout,
            
            allowCredentials: options.allowCredentials.map(c => {
                if (!c.id) throw new Error("Credential ID missing from allowCredentials!");
                return { id: base64URLToBuffer(c.id), type: 'public-key' };
            }),
        };

        showMessage("Security prompt open. Performing local check...", false);
        const assertion = await navigator.credentials.get({ publicKey: publicKeyOptions });

        if (!assertion || !assertion.id) {
             throw new Error("Login prompt failed or was cancelled.");
        }

        const assertionForServer = {
            id: assertion.id,
            rawId: bufferToBase64URL(assertion.rawId),
            type: assertion.type,
            response: {
                clientDataJSON: bufferToBase64URL(assertion.response.clientDataJSON),
                authenticatorData: bufferToBase64URL(assertion.response.authenticatorData),
                signature: bufferToBase64URL(assertion.response.signature),
                userHandle: assertion.response.userHandle ? bufferToBase64URL(assertion.response.userHandle) : null,
            },
        };

        const respVerify = await fetch('/login/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, assertion: assertionForServer }),
        });

        if (!respVerify.ok) {
            const errorData = await respVerify.json().catch(() => ({}));
            throw new Error(errorData.message || `Verification failed with status ${respVerify.status}`);
        }
        const verification = await respVerify.json();

        if (verification.success) {
            localStorage.setItem('currentUsername', username); 

            showMessage('Login successful! Redirecting to Home Page...', false);
            window.location.href = '/home.html'; 
        } else {
            throw new Error(verification.message || verification.error || 'Verification failed');
        }
    } catch (error) {
        showMessage(`Login failed: ${error.message}`, true);
    }
});