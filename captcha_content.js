// Shim for GreaseMonkey/ViolentMonkey functions to make the script work as a Chrome Extension
// Using Background Script to bypass CORS
const GM_xmlhttpRequest = (details) => {
    const { method, url, data, onload } = details;
    
    if (data instanceof FormData) {
        const params = new URLSearchParams();
        for (const pair of data.entries()) {
            params.append(pair[0], pair[1]);
        }
        
        chrome.runtime.sendMessage({
            type: 'GM_xmlhttpRequest',
            details: {
                method: method,
                url: url,
                data: params.toString()
            }
        }, response => {
            if (response && response.success && onload) {
                onload({ responseText: response.responseText });
            }
        });
    } else {
        chrome.runtime.sendMessage({
            type: 'GM_xmlhttpRequest',
            details: {
                method: method,
                url: url,
                data: data
            }
        }, response => {
            if (response && response.success && onload) {
                onload({ responseText: response.responseText });
            }
        });
    }
};

const GM_notification = (message, title) => {
    console.log(`[Extension Notification] ${title}: ${message}`);
    if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body: message });
    } else if ("Notification" in window && Notification.permission !== "denied") {
        Notification.requestPermission();
    }
};

// --- ORIGINAL CODE WRAPPED WITH CONTINUOUS SOLVING LOGIC ---

(function() {
    'use strict';

    const API_KEY = '38a90e803b1bb00340af0138264dd8aa';
    const MAX_WAIT_TIME = 30000;
    const POLL_INTERVAL = 400;
    
    let lastSolvedSrc = ""; // To prevent solving the same image twice

    function getCaptchaBase64() {
        const captchaImg = document.querySelector('img[alt="captcha"]');
        if (!captchaImg || !captchaImg.src || !captchaImg.src.includes('base64,')) {
            return null;
        }
        return {
            base64: captchaImg.src.split(',')[1],
            src: captchaImg.src
        };
    }

    function sendCaptchaTo2Captcha(base64Image) {
        const url = 'https://2captcha.com/in.php';
        const formData = new FormData();
        formData.append('key', API_KEY);
        formData.append('body', base64Image);
        formData.append('method', 'base64');
        formData.append('priority', 1);

        GM_xmlhttpRequest({
            method: 'POST',
            url: url,
            data: formData,
            onload: function(response) {
                const res = response.responseText.split('|');
                if (res[0] === 'OK') {
                    checkCaptchaResult(res[1]);
                } else {
                    console.error('Error sending captcha:', res[0]);
                }
            }
        });
    }

    function checkCaptchaResult(captchaId) {
        const startTime = Date.now();
        const resultUrl = `https://2captcha.com/res.php?key=${API_KEY}&action=get&id=${captchaId}`;
        const interval = setInterval(function() {
            GM_xmlhttpRequest({
                method: 'GET',
                url: resultUrl,
                onload: function(response) {
                    const result = response.responseText;
                    if (result.startsWith('OK|')) {
                        const solvedCaptcha = result.split('|')[1].trim();
                        console.log('Solved CAPTCHA: ', solvedCaptcha);
                        const input = document.querySelector('input[name="txtCaptcha"]');
                        if (input) {
                            // v75: fire native events so site validation detects the value
                            try {
                                var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                                nativeSetter.call(input, solvedCaptcha);
                            } catch(e) { input.value = solvedCaptcha; }
                            input.dispatchEvent(new Event('input',  { bubbles: true }));
                            input.dispatchEvent(new Event('change', { bubbles: true }));
                            input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
                        }
                        clearInterval(interval);
                    } else if (result !== 'CAPCHA_NOT_READY') {
                        console.error('Error retrieving captcha result:', result);
                        clearInterval(interval);
                    }
                    if (Date.now() - startTime > MAX_WAIT_TIME) {
                        console.error('Captcha solving timed out.');
                        clearInterval(interval);
                    }
                }
            });
        }, POLL_INTERVAL);
    }

    function clearCaptchaInput() {
        // v79 FIX: a previous (wrong) captcha attempt can leave stale text in the
        // input field. If we don't clear it, bot.js's "is captcha filled?" check
        // sees the OLD text and clicks LIBRE immediately with the wrong/stale
        // captcha still showing, before the new solve even starts.
        const input = document.querySelector('input[name="txtCaptcha"]');
        if (input && input.value) {
            try {
                var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                nativeSetter.call(input, '');
            } catch(e) { input.value = ''; }
            input.dispatchEvent(new Event('input',  { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            console.log('Cleared stale captcha input (new captcha image detected).');
        }
    }

    function solveCaptcha() {
        const captchaData = getCaptchaBase64();
        if (captchaData && captchaData.src !== lastSolvedSrc) {
            console.log('New captcha detected, solving...');
            lastSolvedSrc = captchaData.src;
            clearCaptchaInput();
            sendCaptchaTo2Captcha(captchaData.base64);
        }
    }

    // --- CONTINUOUS DETECTION ---

    // 1. Initial attempt
    solveCaptcha();

    // 2. Monitor for changes (when captcha is refreshed without page reload)
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            if (mutation.type === 'attributes' && mutation.attributeName === 'src') {
                solveCaptcha();
            }
        }
    });

    function setupObserver() {
        const captchaImg = document.querySelector('img[alt="captcha"]');
        if (captchaImg) {
            observer.observe(captchaImg, { attributes: true });
            console.log('Observer started on captcha image.');
        } else {
            // If image not yet in DOM, wait and try setting up observer again
            setTimeout(setupObserver, 1000);
        }
    }

    setupObserver();

})();
