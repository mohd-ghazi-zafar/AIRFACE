import { state, setState } from '../state/roomState.js';

export async function acquireLocalMedia() {
    // Release any lingering tracks before requesting fresh hardware handles
    stopAllMedia();

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            },
            video: {
                width: { ideal: 1280, max: 1280 },
                height: { ideal: 720, max: 720 },
                frameRate: { ideal: 30, max: 30 },
            },
        });

        setState({
            localStream: stream,
            micEnabled: true,
            camEnabled: true,
            audioOnlyFallback: false,
        });

        return stream;
    } catch (err) {
        // Graceful degradation: try audio-only if camera is missing or blocked
        console.warn('[AirFace] Camera unavailable, falling back to audio-only:', err.name);
        const audioStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            },
            video: false,
        });

        setState({
            localStream: audioStream,
            micEnabled: true,
            camEnabled: false,
            audioOnlyFallback: true,
        });

        return audioStream;
    }
}

export function toggleMicrophone() {
    if (!state.localStream) return false;
    const next = !state.micEnabled;
    state.localStream.getAudioTracks().forEach((track) => {
        track.enabled = next;
    });
    setState({ micEnabled: next });
    return next;
}

export function toggleCamera() {
    if (!state.localStream) return false;
    const videoTracks = state.localStream.getVideoTracks();
    if (videoTracks.length === 0) return false;

    const next = !state.camEnabled;
    videoTracks.forEach((track) => {
        track.enabled = next;
    });
    setState({ camEnabled: next, audioOnlyFallback: false });
    return next;
}

export async function startScreenShare(onEndedCallback) {
    const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 } },
        audio: false,
    });

    const [screenTrack] = screenStream.getVideoTracks();
    screenTrack.onended = () => {
        stopScreenShare();
        if (onEndedCallback) onEndedCallback();
    };

    setState({ screenStream, isScreenSharing: true });
    return screenTrack;
}

export function stopScreenShare() {
    if (state.screenStream) {
        state.screenStream.getTracks().forEach((track) => track.stop());
    }
    setState({ screenStream: null, isScreenSharing: false });
}

export function stopAllMedia() {
    if (state.localStream) {
        state.localStream.getTracks().forEach((track) => track.stop());
    }
    stopScreenShare();
}