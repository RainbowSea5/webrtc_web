<script setup>
import webrtc from './components/webrtc.vue'
import {ref} from 'vue'
import {useMqttStore} from '@/stores/mqtt'

const mqttStore = useMqttStore()

const clientId = ref('meeting_test')
const connected = ref(false)
let showWebrtc = ref(false)

function onConnect() {
    if (!clientId.value) {
        alert('请输入 clientId')
        return
    }

    console.log(clientId)
    mqttStore.connect(clientId.value, connected, () => {
        showWebrtc = true
    })

    mqttStore.subscribe('device/meeting/58/event')
}

</script>

<template>
    <div>
        <select v-model="clientId">
            <option value="meeting_test">meeting_test</option>
            <option value="meeting_test2">meeting_test2</option>
            <option value="meeting_test3">meeting_test3</option>
        </select>

        <button @click="onConnect"
            :disabled="connected">
            {{ connected ? '已连接' : '连接 MQTT' }}
        </button>
    </div>
    <div>
        <webrtc v-if="showWebrtc"/>
    </div>

</template>


<style scoped>
</style>
