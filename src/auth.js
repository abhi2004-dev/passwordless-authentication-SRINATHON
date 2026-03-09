// auth.js
export async function createCredential(publicKey) {
    publicKey.challenge = base64UrlToUint8Array(publicKey.challenge);
    publicKey.user.id = base64UrlToUint8Array(publicKey.user.id);

    const credential = await navigator.credentials.create({ publicKey });

    if (!credential || !credential.rawId) {
        throw new Error("No credential ID returned");
    }

    return {
        id: uint8ArrayToBase64Url(credential.rawId),
        rawId: uint8ArrayToBase64Url(credential.rawId),
        type: credential.type,
        response: {
            attestationObject: uint8ArrayToBase64Url(credential.response.attestationObject),
            clientDataJSON: uint8ArrayToBase64Url(credential.response.clientDataJSON),
        },
    };
}
