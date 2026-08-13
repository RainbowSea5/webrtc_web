<template>
    <div style="padding: 20px">
        <h3>WebRTC 播放器</h3>
        
        <div style="margin-bottom: 20px">
            <label>服务器IP：</label>
            <input v-model="serverIp" type="text" placeholder="192.168.1.100" style="width: 150px; margin-right: 10px" />
            
            <label>端口：</label>
            <input v-model="serverPort" type="text" placeholder="80" style="width: 80px; margin-right: 10px" />
            
            <label>流ID：</label>
            <input v-model="streamId" type="text" placeholder="live/test" style="width: 150px; margin-right: 10px" />
            
            <button @click="startPlay" :disabled="isPlaying" style="padding: 8px 16px; cursor: pointer">
                {{ isPlaying ? '播放中...' : '开始播放' }}
            </button>
            
            <button @click="stopPlay" v-if="isPlaying" style="padding: 8px 16px; cursor: pointer; margin-left: 10px">
                停止播放
            </button>
        </div>

        <div style="margin-bottom: 10px; color: #666">
            状态：{{ statusText }}
        </div>

        <div ref="videoContainer" style="border: 1px solid #ddd; padding: 10px; min-height: 400px; background: #000;">
            <video 
            ref="videoElement" 
            autoplay 
            playsinline 
            muted
            style="width: 100%; max-width: 800px; max-height: 600px; display: block; margin: 0 auto; object-fit: contain;"

        ></video>
        </div>
    </div>
</template>

<script setup>
import { ref, onUnmounted } from 'vue'

const serverIp = ref('192.168.10.25')
const serverPort = ref('80')
const streamId = ref('live/ZECN')
const videoElement = ref(null)
const videoContainer = ref(null)
const isPlaying = ref(false)
const statusText = ref('未连接')

let peerConnection = null
let videoTrack = null

const pcConfig = {
    iceServers: [
    ]
}

async function startPlay() {
    try {
        statusText.value = '正在连接...'
        isPlaying.value = true

        const url = `http://${serverIp.value}:${serverPort.value}/index/api/webrtc`
        
        peerConnection = new RTCPeerConnection(pcConfig)
        
        peerConnection.ontrack = async (event) => {
            console.log('收到track:', event.track.kind)
            if (event.track.kind === 'video') {
                videoTrack = event.track
                const stream = event.streams[0]
                
                const receiver = event.receiver
                const params = receiver.getParameters()
                
                if (params.encodings && params.encodings[0]) {
                    params.encodings[0].jitterBufferMaxPackets = 30
                    params.encodings[0].jitterBufferMinDelay = 1000
                    await receiver.setParameters(params)
                    console.log('RTP接收缓冲区已设置')
                }
                
                videoElement.value.srcObject = stream
                statusText.value = '播放中'
            }
        }

        peerConnection.onicecandidate = async (event) => {
            if (event.candidate) {
                console.log('ICE candidate:', event.candidate)
            }
        }

        peerConnection.onconnectionstatechange = () => {
            console.log('连接状态:', peerConnection.connectionState)
            if (peerConnection.connectionState === 'failed') {
                statusText.value = '连接失败'
                isPlaying.value = false
            } else if (peerConnection.connectionState === 'disconnected') {
                statusText.value = '连接断开'
                isPlaying.value = false
            }
        }

        peerConnection.addTransceiver('video', { direction: 'recvonly' })
        peerConnection.addTransceiver('audio', { direction: 'recvonly' })

        const offer = await peerConnection.createOffer()
        await peerConnection.setLocalDescription(offer)

        statusText.value = '正在交换SDP...'

        const urlParams = new URLSearchParams({
            type: 'play',
            app: streamId.value.split('/')[0] || 'live',
            stream: streamId.value.split('/')[1] || 'test'
        })

        const response = await fetch(`${url}?${urlParams.toString()}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'text/plain'
            },
            body: offer.sdp
        })

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`)
        }

        const data = await response.json()
        
        if (data.code !== 0) {
            throw new Error(data.msg || '服务器返回错误')
        }

        if (data.sdp) {
            await peerConnection.setRemoteDescription({
                type: 'answer',
                sdp: data.sdp
            })
            statusText.value = 'SDP交换完成，等待流...'
        } else {
            throw new Error('未收到SDP answer')
        }

    } catch (error) {
        console.error('播放失败:', error)
        statusText.value = `播放失败: ${error.message}`
        isPlaying.value = false
        stopPlay()
    }
}

function stopPlay() {
    if (peerConnection) {
        peerConnection.close()
        peerConnection = null
    }
    
    if (videoElement.value) {
        videoElement.value.srcObject = null
    }
    
    videoTrack = null
    isPlaying.value = false
    statusText.value = '已停止'
}

onUnmounted(() => {
    stopPlay()
})
</script>

<style scoped>
input {
    padding: 6px;
    border: 1px solid #ddd;
    border-radius: 4px;
}

button {
    background-color: #4CAF50;
    color: white;
    border: none;
    border-radius: 4px;
    transition: background-color 0.3s;
}

button:hover {
    background-color: #45a049;
}

button:disabled {
    background-color: #cccccc;
    cursor: not-allowed;
}
</style>