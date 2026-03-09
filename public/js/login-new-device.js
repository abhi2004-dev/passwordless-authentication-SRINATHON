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

document.addEventListener('DOMContentLoaded', () => {
    // CRITICAL: These IDs must match the HTML file structure
    const loginForm = document.getElementById('new-device-login-form');
    const waitingArea = document.getElementById('waiting-area');
    const messageElement = document.getElementById('message');
    const usernameInput = document.getElementById('username'); 

    // Guard clause: Ensure main elements are found
    if (!loginForm || !waitingArea || !messageElement || !usernameInput) {
        console.error("CRITICAL ERROR: New Device Login HTML elements not found. Check IDs.");
        return;
    }

    loginForm.addEventListener('submit', handleNewDeviceLogin);

    function showMessage(msg, isError = false) {
        messageElement.textContent = msg;
        messageElement.style.color = isError ? '#dc3545' : '#1e7e34'; 
        messageElement.style.display = 'block';
    }

    function toggleWaiting(show) {
        waitingArea.style.display = show ? 'block' : 'none';
        loginForm.style.display = show ? 'none' : 'block';
    }

    async function handleNewDeviceLogin(e) {
        e.preventDefault();
        showMessage(""); 

        const username = usernameInput.value;

        if (!username) {
            showMessage("Username is required.", true);
            return;
        }

        toggleWaiting(true); // Now reliably shows the spinner

        try {
            // 1. Send request to the backend to start the approval flow
            const requestResponse = await fetch('/request-approval', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username })
            });

            const requestData = await requestResponse.json();

            if (!requestResponse.ok) {
                toggleWaiting(false);
                throw new Error(requestData.message || 'Failed to start approval flow.');
            }

            showMessage("Approval request sent. Waiting for your confirmation...", false);

            // 2. Start polling the backend to see if approval has been granted
            await waitForApproval(username);

            // 3. This block executes only after approval is confirmed
            showMessage("Login Approved! Redirecting to Home Page...", false);
            window.location.href = '/home.html'; 

        } catch (error) {
            console.error("New Device Login error:", error);
            toggleWaiting(false);
            showMessage(`Login failed: ${error.message}`, true);
        }
    }

    /**
     * Polls the server indefinitely until approval is granted.
     */
    async function waitForApproval(username) {
        const checkInterval = 2000; // Check every 2 seconds
        
        while (true) {
            const statusResponse = await fetch('/approval-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username })
            });

            if (statusResponse.ok) {
                const statusData = await statusResponse.json();
                
                if (statusData.approved) { 
                    // CRITICAL FIX: Set local storage and return to break the loop
                    localStorage.setItem('currentUsername', username); 
                    return username; 
                }
            }

            await new Promise(resolve => setTimeout(resolve, checkInterval));
        }
    }
});