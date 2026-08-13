// stores/mqtt.js
import { defineStore } from 'pinia'
import mqtt from 'mqtt'

export const useMqttStore = defineStore('mqtt', {
    state: () => ({
        client: null,
        connected: false,

        callbacks: {} ,
        client_id: null,
    }),

    actions: {
        connect(addr,client_id,is_connected,onConnected) {
            this.disconnect();
//            if (this.client) return
            this.client_id = client_id
            let url =  'ws://' + addr +':9810/mqtt';
            console.log(url)
            this.client = mqtt.connect(url,{
                clientId: client_id, //Web_1
                clean: true,
                keepalive: 70,
                reconnectPeriod: 0,
                username: "",
                password: ""
            })

            this.client.on('message', (topic, payload) => {
                this.handleMessage(topic, payload)
            })

            // 连接成功时
            this.client.on('connect', function () {
                is_connected.value = true
                console.log('已连接到 MQTT 服务器');
                onConnected()
            });

            this.client.on('error', (err) => {
                console.error('连接错误:', err);
            })
            this.client.on('close', () => {
                is_connected.value = false
                console.error('链接断开:');
            })
        },

        disconnect(){
            if(this.client && this.client.connected){
                this.client.close()
                this.client = null
            }
        },
        handleMessage(topic, payload) {
            console.log("收到消息"+topic.toString())
            console.log(payload.toString())
            try {
                const obj = JSON.parse(payload.toString());
                this.dispatch(topic,obj)
            } catch (e) {
                console.error("JSON 解析失败:", e);
            }

        },

        subscribe(topic) {
            this.client?.subscribe(topic)
        },

        // 注册回调
        on(topic, fn) {
            if (!this.callbacks[topic]) {
                this.callbacks[topic] = new Set()
            }
            this.callbacks[topic].add(fn)
        },

        // 取消回调
        off(topic, fn) {
            this.callbacks[topic]?.delete(fn)
        },

        // 分发
        dispatch(topic, msg) {
            this.callbacks[topic]?.forEach(fn => fn(msg))
        },
        getClientId(){
            return this.client_id;
        },
        publish(topic,str){
            console.log("发送" + topic)
            console.log(str)
            this.client?.publish(topic,str)
        },
    }
})
