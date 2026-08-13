<template>
    <div style="padding: 20px">
        <div>会议id：{{MeetingId}}&nbsp;&nbsp;主持人：{{Leader}}</div>
        <div style="display: flex; gap: 20px">
            <div>
                <h3>本地视频（推流）</h3>
                <div ref ="localVideo"></div>
            </div>

            <div>
                <h3>远端视频（拉流）</h3>
                <div ref ="remoteVideo"></div>
            </div>
        </div>

        <br/>

        <div class="w200">
            <label >
                <input type="checkbox" v-model="useSystemAudio" />
                {{ useSystemAudio ?'系统声音':'外部麦克风' }}
            </label>
        </div>
        <button class="ml" @click="start(true)">{{ audioButtonText }}</button>

        <br/>
        <div class="w200">
            <label>
                <input type="checkbox" v-model="useSystemVideo" />
                {{ useSystemVideo ? '系统画面' : '摄像头' }}
            </label>
        </div>
        <button class="ml" @click="start(false)">{{ videoButtonText }}</button>

        <div class="container">
            <!-- 左侧：竖向列表 -->
            <div class="left" ref="memberList">
            </div>

            <!-- 右侧：textarea 包裹 -->
            <div class="right">
                <textarea
                    ref="logTextarea"
                    v-model="text"
                    rows="16"
                    cols="100"
                    contenteditable="false"
                    style="font-size: 20px;"
                ></textarea>
            </div>
        </div>


    </div>
</template>

<script setup>

import {callWithAsyncErrorHandling, nextTick, onMounted, watch} from 'vue'
import {ref, onUnmounted} from 'vue'
import {useMqttStore} from '@/stores/mqtt'
const mqttStore = useMqttStore()
const text = ref('')
const localVideo = ref(null)
const remoteVideo = ref(null)
let audioButtonText=ref("点击讲话")
let logTextarea = ref(null)
const useSystemAudio = ref(false)
const useSystemVideo = ref(false)
let videoButtonText=ref("共享画面")
let memberList = ref(null)
let MeetingId = ref("272534769389701")
let Leader = ref("null")
let sharedAudio = {
    pc : null,
    stream : null,
}
let sharedVideo = {
    pc : null,
    stream : null,
}

let otherStream = {}
let memberInfos={}

const pcConfig = {iceServers: []}

const MessageType = Object.freeze({
    MeetingSyncRoomStatus: 300,
    MeetingPushAudio: 301,
    MeetingPlayAudio: 302,
    MeetingPushVideo: 303,
    MeetingPlayVideo: 304,
    MeetingNotifyOne: 305,
    MeetingMuteAll: 306,
    MeetingMuteOne: 307,
});
const MeetingEventType = Object.freeze({
    Invite: 1,
    Kick: 2,
    UserEnter: 3,
    UserLeave: 4,

    Mute: 6,
    DisBand: 7,
    StartStream: 8,
    Streaming: 9,
    StartSpeaking: 10,
    EndOfSpeech: 11,

    CloseStream: 15,

    StartVideo: 19,
    Videoing: 20,
    StopVideo: 21,
    ChangeVideoPermission: 22,
    ChangeLeader: 23,
    OnNewMessage: 24,
    ChangeInvitePermission: 25
});

function isAtBottom(el) {
    return el.scrollHeight - el.scrollTop - el.clientHeight < 5
}

watch(text, async () => {
    const el = logTextarea.value
    if (!el) return

    const shouldScroll = isAtBottom(el)
    await nextTick()
    if (shouldScroll) {
        el.scrollTop = el.scrollHeight
    }
})

function memberIsPushingAudio(member_info){
    return member_info.status & 0b01
}
function memberIsPushingVideo(member_info){
    return member_info.status & 0b10
}

async function checkPlayStream(member_info){
    if(memberIsPushingAudio(member_info)){
        await playStream(member_info.user_id,true)
    }
    if(memberIsPushingVideo(member_info)){
        await playStream(member_info.user_id,false)
    }
}

async function updateListItem(member_info){
    console.log(member_info)
    memberIsPushingAudio(member_info) ? member_info.audio_dom.classList.add("green_background")
        : member_info.audio_dom.classList.remove("green_background")

    member_info.audio_dom.textContent = member_info.mute?"🚭":((member_info.status & 0b01) ? "🎤":"🔕")

    memberIsPushingVideo(member_info) ? member_info.video_dom.classList.add("green_background")
        : member_info.video_dom.classList.remove("green_background")

    member_info.video_dom.textContent = (member_info.status & 0b10) ? "📹":"⬛";
}

async function onUserEnter(member_info) {
    const item = document.createElement('div');
    item.classList.add("item")
    item.textContent = member_info.user_id

    const con = document.createElement('div');
    con.classList.add("icons")

    const audio_icon = document.createElement('div');
    audio_icon.classList.add("icon")
    con.append(audio_icon)

    const video_icon = document.createElement('div');
    video_icon.classList.add("icon")
    con.append(video_icon)

    item.append(con)

    member_info.dom = item
    member_info.audio_dom = audio_icon
    member_info.video_dom = video_icon
    await updateListItem(member_info)
    await checkPlayStream(member_info)
    memberList.value.append(item)
}

async function onUserLeave(member_info) {
    member_info.audio_dom?.remove()
    member_info.video_dom?.remove()
    member_info.dom?.remove()
    memberInfos[member_info.user_id] = null
    await closeUserStream(member_info.user_id,true,true)
}

async function start(is_audio) {
    const shared_obj = is_audio?sharedAudio:sharedVideo

    let pc = shared_obj.pc
    if (pc && (pc.connectionState === 'connected' || pc.connectionState === 'connecting')) {
        shared_obj.dom?.remove()
        shared_obj.pc?.close()
        shared_obj.stream?.getTracks().forEach(t => t.stop())
        shared_obj.pc = null
        shared_obj.stream = null
        if(is_audio){
            audioButtonText = "点击讲话"
        }else{
            videoButtonText = "共享画面"
        }
        return;
    }

    console.log("isaudio"+is_audio)
    console.log("useSystemAudio"+useSystemAudio.value)
    if (is_audio ? useSystemAudio.value : useSystemVideo.value) {
        //屏幕 / 窗口 / 标签页（让用户选）
        shared_obj.stream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true
        })
    }else{
        shared_obj.stream = await navigator.mediaDevices.getUserMedia({
            audio: is_audio,
            video: !is_audio
        })
    }

    if(!is_audio){
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        video.srcObject = shared_obj.stream;
        video.width=320
        video.muted = true
        shared_obj.dom = video
        localVideo.value.append(video)
    }

    shared_obj.pc = new RTCPeerConnection(pcConfig)
    pc = shared_obj.pc
    shared_obj.stream.getTracks().forEach(track => {
        if((is_audio && track.kind === "audio") || (!is_audio && track.kind === "video")){
            shared_obj.pc.addTrack(track, shared_obj.stream)
        }
    })

    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)

    let msg = {
        sdp:offer.sdp,
        type: is_audio?MessageType.MeetingPushAudio:MessageType.MeetingPushVideo,
        user_id: mqttStore.getClientId(),
    }
    const str = JSON.stringify(msg)
    mqttStore.publish("device/meeting/"+MeetingId.value,str)
}

async function onP2PMsg(obj) {
    // text.value += "\n"+ JSON.stringify(obj);
    console.log("收到消息" + JSON.stringify(obj))
    const type = obj?.type
    const err_id = obj?.err_id
    let have_error = !!err_id
    if(have_error){
        text.value += ("返回错误" + err_id +"\n");
    }
    //text.value += "P2P消息" + type + "\n";

    switch (type) {
        case MessageType.MeetingSyncRoomStatus: {
            MeetingId.value = obj.id
            Leader = obj.leader
            let members = obj.members
            console.log(obj)
            for (const user_obj of Object.values(members)) {
                let user_id = user_obj.user_id
                if(!memberInfos[user_id]) {
                    memberInfos[user_id] = user_obj
                    await onUserEnter(memberInfos[user_id])
                }
            }
            break;
        }
        case MessageType.MeetingPushAudio: {
            if(have_error){
                text.value += "本地讲话，错误，关闭未完成的推流\n"
                sharedAudio.pc?.close()
                sharedAudio.stream?.getTracks().forEach(t => t.stop())
            }else{
                text.value += "本地讲话，设置远端sdp\n"
                await sharedAudio.pc.setRemoteDescription({sdp:obj.sdp,type:"answer"});
                audioButtonText = "讲话中"
            }
            break;
        }
        case MessageType.MeetingPlayAudio: {
            // text.value += "\nMeetingPlayAudio"
            // console.log(otherStream)
            let pc = otherStream[obj.target_user_id]?.audio?.pc
            await pc?.setRemoteDescription({sdp:obj.sdp,type:"answer"});

            break;
        }
        case MessageType.MeetingPushVideo: {
            if(have_error) {
                text.value += "本地共享画面错误，关闭未完成的推流\n"
                sharedVideo.pc?.close()
                sharedVideo.stream?.getTracks().forEach(t => t.stop())
                sharedVideo.dom?.remove()
            }else{
                text.value += "本地共享画面，设置Remote sdp\n"
                videoButtonText = "共享画面中"
                await sharedVideo.pc.setRemoteDescription({sdp:obj.sdp,type:"answer"});
            }
            break;
        }
        case MessageType.MeetingPlayVideo: {
            let pc = otherStream[obj.target_user_id]?.video?.pc
            await pc?.setRemoteDescription({sdp:obj.sdp,type:"answer"});
            break;
        }
        case MessageType.MeetingNotifyOne: {
            text.value += "你有一个新会议" + obj.meeting_id
            break;
        }
    }
}

/**
 * const audio = new Audio();
 * audio.src = 'audio.m3u8';   // 或 mp3 / m4a
 * audio.autoplay = true;
 * audio.muted = false;
 *
 * audio.play().catch(err => {
 *   console.warn('play failed:', err);
 * });
 */

async function playStream(target_user_id,is_audio){
    text.value += "\n开始播放" + target_user_id

    await closeUserStream(target_user_id,is_audio,!is_audio)
    const user_stream_info = otherStream[target_user_id] ??= {};
    let obj = is_audio?(user_stream_info.audio ??= {}):(user_stream_info.video ??= {})

    obj.pc = new RTCPeerConnection(pcConfig)
    if(is_audio)
        obj.pc.addTransceiver('audio', { direction: 'recvonly' });
    else
        obj.pc.addTransceiver('video', { direction: 'recvonly' });

    obj.pc.ontrack = (event) => {
        console.log('收到远端 track', event.track.kind);
        const stream = event.streams[0];

        if (event.track.kind === 'audio') {
            const audio = new Audio();
            audio.autoplay = true;
            audio.srcObject = stream;
            obj.dom = audio;
        }

        if (event.track.kind === 'video') {
            const video = document.createElement('video');
            video.id = crypto.randomUUID();
            video.autoplay = true;
            video.playsInline = true;
            video.srcObject = stream;
            video.width=320
            obj.dom = video;
            remoteVideo.value.append(video)
        }
    };

    const offer = await obj.pc.createOffer()
    await obj.pc.setLocalDescription(offer)

    let msg = {
        sdp:offer.sdp,
        type: is_audio?MessageType.MeetingPlayAudio:MessageType.MeetingPlayVideo,
        user_id: mqttStore.getClientId(),
        target_user_id: target_user_id
    }
    const str = JSON.stringify(msg)
    mqttStore.publish("device/meeting/"+MeetingId.value,str)
}

async function closeDomPlayer(dom_obj){
    if (dom_obj) {
        dom_obj.pause()
        dom_obj.srcObject?.getTracks().forEach(t => t.stop());
        dom_obj.srcObject = null;
        dom_obj.remove()
    }
}

async function closeUserStream(user_id,close_audio,close_video){
    // text.value += "\n关闭流" + user_id + close_audio + close_video;
    let user_stream_obj = otherStream[user_id]
    if(user_stream_obj) {
        if (close_audio && user_stream_obj.audio) {
            let audio_obj = user_stream_obj.audio
            await audio_obj.pc?.close()
            await closeDomPlayer(audio_obj.dom)
            user_stream_obj.audio = null
        }
        if (close_video && user_stream_obj.video) {
            let video_obj = user_stream_obj.video
            await video_obj.pc?.close()
            await closeDomPlayer(video_obj?.dom)
            user_stream_obj.video = null
        }
    }
}

async function onMeetingEvent(obj) {
    const type = obj?.type
    const user_id = obj?.user_id
    switch (type) {
        case MeetingEventType.Invite: {
            text.value += ("[Event] 被邀请" + obj["user_ids"].toString());
            break;
        }
        case MeetingEventType.Kick: {
            text.value += ("[Event] 被踢掉"+obj["user_ids"].toString());
            for(const each_user_id of obj["user_ids"]){
                await closeUserStream(each_user_id,true,true)
            }
            break;
        }
        case MeetingEventType.UserEnter: {
            text.value += ("[Event] 进入会议" + user_id);
            if(!memberInfos[user_id]) {
                memberInfos[user_id] ??= {user_id, mute: obj.mute,status:0}
                await onUserEnter(memberInfos[user_id])
            }
            break;
        }
        case MeetingEventType.UserLeave: {
            text.value += ("[Event] 离开会议" + user_id);
            if(memberInfos[user_id]) {
                await onUserLeave(memberInfos[user_id])
            }
            break;
        }
        case MeetingEventType.Mute: {
            let mute = obj["mute"];
            text.value += ("[Event]" + user_id.empty()?"全体":user_id + "被" + mute?"":"解除" + "禁言");
            break;
        }
        case MeetingEventType.DisBand: {
            text.value += ("[Event]结束");
            break;
        }
        case MeetingEventType.StartStream: {
            text.value += ("[Event] 请求说话"+ user_id);
            break;
        }
        case MeetingEventType.Streaming: {
            let member_info = memberInfos[user_id]

            text.value += ("[Event] 讲话中"+user_id);
            if(user_id !== mqttStore.getClientId()){
                await playStream(user_id,true)
            }
            member_info.status|=0b01;
            await updateListItem(member_info)
            break;
        }
        case MeetingEventType.StartSpeaking: {
            text.value += ("[Event] 开始发言"+ user_id);
            break;
        }
        case MeetingEventType.EndOfSpeech: {
            text.value += ("[Event] 结束发言"+user_id);
            break;
        }
        case MeetingEventType.CloseStream: {
            let member_info = memberInfos[user_id]

            text.value += ("[Event] 讲话结束"+user_id);
            await closeUserStream(user_id,true,false)
            member_info.status^=0b01;
            await updateListItem(member_info)
            break;
        }
        case MeetingEventType.StartVideo: {
            text.value += ("[Event] 请求共享画面"+user_id);
            break;
        }
        case MeetingEventType.Videoing: {
            text.value += ("[Event] 共享画面中"+user_id);

            let member_info = memberInfos[user_id]

            if(user_id !== mqttStore.getClientId()){
                await playStream(user_id,false)
            }
            member_info.status|=0b10;
            await updateListItem(member_info)
            break;
        }
        case MeetingEventType.StopVideo: {
            let member_info = memberInfos[user_id]

            text.value += ("[Event] 停止共享画面"+user_id);
            await closeUserStream(user_id,false,true)
            member_info.status^=0b10;
            await updateListItem(member_info)
            break;
        }
        case MeetingEventType.ChangeVideoPermission: {
            text.value += ("[Event] "+obj["can_shared"]?"允许共享画面":"禁止共享画面");
            break;
        }
        case MeetingEventType.ChangeLeader: {
            text.value += ("[Event] 当前主持人为 " + obj["leader"]);
            Leader = obj["leader"]
            break;
        }
        case MeetingEventType.OnNewMessage: {
            text.value += ("[Event] 新聊天消息 " + user_id);
            break;
        }
        case MeetingEventType.ChangeInvitePermission: {
            text.value += ("[Event] " + obj["can_invite"]?"成员能够邀请了":"禁止成员邀请");
            break;
        }
        default:{
            return;
        }
    }
    text.value += "\n";
}
onMounted(() => {
    mqttStore.on('device/p2p/' + mqttStore.getClientId(), onP2PMsg)
    mqttStore.on('device/meeting/'+MeetingId.value+'/event', onMeetingEvent)
    let x = {type:300,user_id : mqttStore.getClientId()}
    mqttStore.publish("device/meeting/"+MeetingId.value,JSON.stringify(x))
})

onUnmounted(() => {
    mqttStore.off('device/p2p/' + mqttStore.getClientId(), onP2PMsg)
    mqttStore.off('device/meeting/' + MeetingId + '/event', onMeetingEvent)
})
onUnmounted(() => {
    sharedVideo.pc?.close()
    sharedVideo.stream?.getTracks().forEach(t => t.stop())
    sharedAudio.pc?.close()
    sharedAudio.stream?.getTracks().forEach(t => t.stop())
    Object.keys(otherStream).forEach(user_id => {
        closeUserStream(user_id,true,true)
    })
})
</script>

<style>
.ml {
    margin-left: 12px;
}
.w200{
    display: inline-flex;
    align-items: center;
    width: 200px;
    margin-top: 10px;
    margin-bottom: 10px;
}
.container {
    display: flex;
    height: 100%;           /* 或者 100vh */
    width: 100%;
    border: 1px solid #3362d4;
}

/* 左边列表 */
.left {
    width: 200px;           /* 固定宽度 */
    display: flex;
    flex-shrink: 0;
    flex-direction: column; /* 竖着排 */
    border-right: 1px solid #ddd;
}

/* 左边每一项 */
.left .item {
    padding: 10px 20px;
    cursor: pointer;
    display: flex;
    border: 1px solid #3362d4;
}

.left .item:hover {
    background: #f5f5f5;
}

/* 右边内容区 */
.right {
    flex: 1;                /* 占剩余空间 */
    padding: 8px;
    display: flex;
    min-width: 0;
}

.icons{
    margin-left: auto;
    display: flex;       /* 两个 icon 并排 */
    gap: 6px;             /* icon 间距 */
}
.icon {
    height: 100%;
    aspect-ratio: 1 / 1;  /* 宽 = 高 */
}

.green_background{
    background: #67df2b;
}
</style>