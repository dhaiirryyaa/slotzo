package app.slotzo.installed

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import `in`.slotzo.mobile.Alerts

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = Alerts.token(this,token)
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data["sync"]=="inbox") Alerts.refresh(this)
    }
}
