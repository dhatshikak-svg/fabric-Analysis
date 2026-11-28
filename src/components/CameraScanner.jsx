import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, RefreshCw, SwitchCamera } from 'lucide-react';

function cameraError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') return 'Camera access was denied. Allow camera permission in your browser, or upload an image instead.';
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') return 'No camera was found on this device. You can upload an image instead.';
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') return 'The camera may be in use by another application. Close it and try again.';
  if (error?.name === 'OverconstrainedError') return 'That camera is unavailable. Try switching cameras.';
  return error?.message || 'The camera could not be started. Use localhost or HTTPS and check browser permissions.';
}

export default function CameraScanner({ onCapture, capturedUrl }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(false);
  const [active, setActive] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  function stopCamera() {
    requestIdRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (mountedRef.current) setActive(false);
  }

  async function startCamera(mode = facingMode) {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not supported in this browser. Use a current browser over HTTPS or localhost.');
      return;
    }
    setStarting(true);
    stopCamera();
    const requestId = requestIdRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: mode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (mountedRef.current && requestId === requestIdRef.current) setActive(true);
    } catch (cameraFailure) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
        setActive(false);
        setError(cameraError(cameraFailure));
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setStarting(false);
    }
  }

  async function switchCamera() {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    await startCamera(nextMode);
  }

  function capture() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) onCapture(new File([blob], `fabric-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      stopCamera();
    }, 'image/jpeg', 0.94);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (capturedUrl) stopCamera();
  }, [capturedUrl]);

  return (
    <section className="scanner-panel">
      <div className="panel-heading">
        <div><span className="eyebrow">01 / LIVE CAPTURE</span><h2>Camera scanner</h2></div>
        <span className={active ? 'live-indicator is-live' : 'live-indicator'}><i />{active ? 'Live' : 'Standby'}</span>
      </div>
      <div className={`camera-stage ${capturedUrl ? 'has-capture' : ''}`}>
        {capturedUrl ? <img className="capture-preview" src={capturedUrl} alt="Captured fabric sample" /> : <>
          <video ref={videoRef} className={active ? 'camera-video visible' : 'camera-video'} autoPlay playsInline muted />
          {!active && <div className="camera-empty"><div className="camera-empty-icon"><Camera size={24} /></div><strong>Ready when you are</strong><span>Place your fabric inside the scanning frame.</span></div>}
          {active && <div className="scan-guide" aria-hidden="true"><span /><span /><span /><span /></div>}
        </>}
        <span className="stage-tag">{capturedUrl ? 'CAPTURED IMAGE' : active ? 'CAMERA FEED' : 'CAMERA VIEW'}</span>
      </div>
      <p className="camera-note">Keep the fabric flat and clearly visible. Use even lighting and avoid shadows.</p>
      {error && <div className="error-message" role="alert"><CameraOff size={17} />{error}</div>}
      <div className="camera-actions">
        {!capturedUrl && !active && <button className="button button-primary" onClick={() => startCamera()} disabled={starting}><Camera size={16} />{starting ? 'CONNECTING…' : 'START CAMERA'}</button>}
        {active && <>
          <button className="button button-primary" onClick={capture}><Camera size={16} />CAPTURE FABRIC</button>
          <button className="button button-quiet" onClick={switchCamera} aria-label="Switch camera"><SwitchCamera size={17} /><span>Switch</span></button>
          <button className="button button-quiet" onClick={stopCamera} aria-label="Stop camera"><CameraOff size={17} /></button>
        </>}
        {capturedUrl && <button className="button button-quiet" onClick={() => onCapture(null)}><RefreshCw size={16} />RETAKE IMAGE</button>}
      </div>
    </section>
  );
}
