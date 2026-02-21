const video = document.getElementById('webcam');
const drawCanvas = document.getElementById('draw-canvas');
const skeletonCanvas = document.getElementById('skeleton-canvas');
const drawCtx = drawCanvas.getContext('2d');
const skelCtx = skeletonCanvas.getContext('2d');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const gestureIndicator = document.getElementById('gesture-indicator');
const loadingOverlay = document.getElementById('loading-overlay');
const btnClear = document.getElementById('btn-clear');
const strokeSizeInput = document.getElementById('stroke-size');
const colorSwatches = document.querySelectorAll('.color-swatch');

let currentColor = '#FFD700';
let strokeWidth = 5;
let isWriting = false;
let prevPoint = null;
let handPresent = false;
let gestureTimeout = null;

const FINGER_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
];

function resizeCanvases() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    const tempData = drawCtx.getImageData(0, 0, drawCanvas.width, drawCanvas.height);

    drawCanvas.width = w;
    drawCanvas.height = h;
    skeletonCanvas.width = w;
    skeletonCanvas.height = h;

    if (tempData.width > 0 && tempData.height > 0) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = tempData.width;
        tempCanvas.height = tempData.height;
        tempCanvas.getContext('2d').putImageData(tempData, 0, 0);
        drawCtx.drawImage(tempCanvas, 0, 0, tempData.width, tempData.height, 0, 0, w, h);
    }
}

window.addEventListener('resize', resizeCanvases);
resizeCanvases();

function isFingerExtended(landmarks, tipIdx, pipIdx) {
    return landmarks[tipIdx].y < landmarks[pipIdx].y;
}

function isThumbExtended(landmarks) {
    return Math.abs(landmarks[4].x - landmarks[2].x) > 0.05;
}

function detectGesture(landmarks) {
    const indexExtended = isFingerExtended(landmarks, 8, 6);
    const middleExtended = isFingerExtended(landmarks, 12, 10);
    const ringExtended = isFingerExtended(landmarks, 16, 14);
    const pinkyExtended = isFingerExtended(landmarks, 20, 18);
    const thumbExtended = isThumbExtended(landmarks);

    if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
        return 'writing';
    }

    if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
        return 'erasing';
    }

    if (thumbExtended && indexExtended && middleExtended && ringExtended && pinkyExtended) {
        return 'open';
    }

    if (!thumbExtended && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
        return 'fist';
    }

    return 'idle';
}

function drawSkeleton(landmarks) {
    const w = skeletonCanvas.width;
    const h = skeletonCanvas.height;

    skelCtx.clearRect(0, 0, w, h);

    FINGER_CONNECTIONS.forEach(([i, j]) => {
        const x1 = (1 - landmarks[i].x) * w;
        const y1 = landmarks[i].y * h;
        const x2 = (1 - landmarks[j].x) * w;
        const y2 = landmarks[j].y * h;

        skelCtx.beginPath();
        skelCtx.moveTo(x1, y1);
        skelCtx.lineTo(x2, y2);
        skelCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        skelCtx.lineWidth = 2;
        skelCtx.stroke();
    });

    landmarks.forEach((lm, idx) => {
        const x = (1 - lm.x) * w;
        const y = lm.y * h;

        const isTip = [4, 8, 12, 16, 20].includes(idx);
        const radius = isTip ? 6 : 4;

        skelCtx.beginPath();
        skelCtx.arc(x, y, radius, 0, Math.PI * 2);
        skelCtx.fillStyle = isTip ? '#ffffff' : 'rgba(255, 255, 255, 0.75)';
        skelCtx.fill();

        if (isTip) {
            skelCtx.beginPath();
            skelCtx.arc(x, y, radius + 4, 0, Math.PI * 2);
            skelCtx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            skelCtx.lineWidth = 1.5;
            skelCtx.stroke();
        }
    });
}

function drawNeonLine(x1, y1, x2, y2) {
    drawCtx.save();

    drawCtx.globalCompositeOperation = 'lighter';

    drawCtx.beginPath();
    drawCtx.moveTo(x1, y1);
    drawCtx.lineTo(x2, y2);
    drawCtx.strokeStyle = currentColor;
    drawCtx.lineWidth = strokeWidth + 8;
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.shadowColor = currentColor;
    drawCtx.shadowBlur = 30;
    drawCtx.globalAlpha = 0.15;
    drawCtx.stroke();

    drawCtx.beginPath();
    drawCtx.moveTo(x1, y1);
    drawCtx.lineTo(x2, y2);
    drawCtx.strokeStyle = currentColor;
    drawCtx.lineWidth = strokeWidth + 3;
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.shadowColor = currentColor;
    drawCtx.shadowBlur = 18;
    drawCtx.globalAlpha = 0.4;
    drawCtx.stroke();

    drawCtx.beginPath();
    drawCtx.moveTo(x1, y1);
    drawCtx.lineTo(x2, y2);
    drawCtx.strokeStyle = '#ffffff';
    drawCtx.lineWidth = strokeWidth;
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.shadowColor = currentColor;
    drawCtx.shadowBlur = 12;
    drawCtx.globalAlpha = 0.9;
    drawCtx.stroke();

    drawCtx.restore();
}

function eraseAt(x, y) {
    drawCtx.save();
    drawCtx.globalCompositeOperation = 'destination-out';
    drawCtx.beginPath();
    drawCtx.arc(x, y, 30, 0, Math.PI * 2);
    drawCtx.fill();
    drawCtx.restore();
}

function setGestureIndicator(gesture) {
    const icons = {
        writing: '✍️',
        erasing: '🧹',
        open: '✋',
        fist: '✊',
        idle: ''
    };

    const icon = icons[gesture] || '';
    gestureIndicator.textContent = icon;

    if (icon) {
        gestureIndicator.classList.add('visible');
    } else {
        gestureIndicator.classList.remove('visible');
    }
}

function updateStatus(state, text) {
    statusDot.className = '';
    if (state) statusDot.classList.add(state);
    statusText.textContent = text;
}

function onResults(results) {
    skelCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];

        if (!handPresent) {
            handPresent = true;
        }

        drawSkeleton(landmarks);

        const gesture = detectGesture(landmarks);
        setGestureIndicator(gesture);

        const w = drawCanvas.width;
        const h = drawCanvas.height;
        const tipX = (1 - landmarks[8].x) * w;
        const tipY = landmarks[8].y * h;

        if (gesture === 'writing') {
            updateStatus('writing', 'Yazılıyor...');

            if (prevPoint) {
                drawNeonLine(prevPoint.x, prevPoint.y, tipX, tipY);
            }
            prevPoint = { x: tipX, y: tipY };
            isWriting = true;
        } else if (gesture === 'erasing') {
            updateStatus('active', 'Siliniyor...');
            eraseAt(tipX, tipY);
            prevPoint = null;
            isWriting = false;
        } else {
            if (isWriting) {
                prevPoint = null;
                isWriting = false;
            }
            updateStatus('active', 'El algılandı.');
        }
    } else {
        handPresent = false;
        prevPoint = null;
        isWriting = false;
        setGestureIndicator('');
        updateStatus('active', 'El bekleniyor...');
    }
}

btnClear.addEventListener('click', () => {
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
});

colorSwatches.forEach(swatch => {
    swatch.addEventListener('click', () => {
        colorSwatches.forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
        currentColor = swatch.dataset.color;
    });
});

strokeSizeInput.addEventListener('input', (e) => {
    strokeWidth = parseInt(e.target.value, 10);
});

async function init() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'user',
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        });

        video.srcObject = stream;

        await new Promise(resolve => {
            video.onloadedmetadata = resolve;
        });

        const hands = new Hands({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`;
            }
        });

        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.6
        });

        hands.onResults(onResults);

        const camera = new Camera(video, {
            onFrame: async () => {
                await hands.send({ image: video });
            },
            width: 1280,
            height: 720
        });

        await camera.start();

        loadingOverlay.classList.add('hidden');
        updateStatus('active', 'Hazır — Elinizi gösterin.');
    } catch (err) {
        loadingOverlay.querySelector('p').textContent = 'Kamera erişimi reddedildi.';
        loadingOverlay.querySelector('.loader-ring').style.borderTopColor = '#FF3860';
        updateStatus('', 'Kamera hatası.');
    }
}

init();
