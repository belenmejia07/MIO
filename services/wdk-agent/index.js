// services/wdk-agent/index.js
import crypto from 'crypto';
import { exec } from 'child_process';
import util from 'util';
import WDK from '@tetherto/wdk';
import WalletManagerEvm from '@tetherto/wdk-wallet-evm';

const RPC_URL = process.env.WDK_RPC_URL;
const WEBHOOK_URL = process.env.BACKEND_WEBHOOK_URL;
const POLLING_INTERVAL = 5000; 
const MOCK_WDK = process.env.MOCK_WDK === 'true';
const processedTransactions = new Set();

const execPromise = util.promisify(exec);


function generarTokenReserva(order_id, product_id, buyer_wallet, tx_hash, timestamp) {

    const rawData = `${order_id}|${product_id}|${buyer_wallet}|${tx_hash}|${timestamp}`;
    const reservationHash = crypto.createHash('sha256').update(rawData).digest('hex');
    console.log(`[TOKENIZACIÓN] Hash generado: 0x${reservationHash}`);
    return `0x${reservationHash}`;
}
console.log(" Iniciando Agente WDK de Tether");

async function startAgent() {
    try {
        console.log(`Conectando a la red mediante: ${RPC_URL}`);
        console.log(`Modo Mock WDK: ${MOCK_WDK ? 'ACTIVADO (Simulación)' : 'DESACTIVADO (Real)'}`);

        setInterval(async () => {
            console.log("Buscando nuevas transacciones...");
            
            if (MOCK_WDK) {
                const currentTimestamp = new Date().toISOString();
                const mockPayment = {
                    order_id: "ORD-123", 
                    product_id: "PRENDA-023",
                    amount: "15",
                    tx_hash: `0xabc123simulacion_${Date.now()}`,
                    token_id: "USDT",
                    timestamp: currentTimestamp,
                    buyer_wallet: "0xCompradorPrueba...",
                    reservation_hash: generarTokenReserva("ORD-123", "PRENDA-023", "0xCompradorPrueba", `0xabc123simulacion_${Date.now()}`, currentTimestamp)
                }; 

                await notificarBackend(mockPayment);
            } else { 
                console.log("Consultando la blockchain de Sepolia con WDK...");

                try {
                    const seedPhrase = process.env.WDK_TESTNET_PRIVATE_KEY;
                    
                    const wdk = new WDK(seedPhrase)
                        .registerWallet('ethereum', WalletManagerEvm, {
                            provider: RPC_URL
                        });
                        
                    console.log("Wallet EVM registrada y conectada correctamente.");

                    const account = await wdk.getAccount('ethereum', 0);
                    const address = await account.getAddress();
                    console.log(`Escuchando pagos en la dirección: ${address}`);

                    const pendingOrder = {
                        order_id: "ORD-999",
                        product_id: "PRENDA-023",
                        expected_amount: "15", 
                        buyer_wallet: "0xAddressDeTuCompradoraDePrueba" 
                    };
                    
                     console.log("Ejecutando CLI de WDK para buscar pagos...");
                    
                    const comandoCLI = `npx wdk get history --network sepolia --token usdt --json`;
                    const { stdout, stderr } = await execPromise(comandoCLI);

                    if (stderr) {
                        console.error("Advertencia del CLI:", stderr);
                    }

                    const transfers = JSON.parse(stdout);

                    for (const tx of transfers) {
                        const txHash = tx.hash || tx.transactionHash; 
                        
                        // REGLA: Idempotencia 
                        if (processedTransactions.has(txHash)) {
                            // already_processed = true
                            continue; 
                        }

                        // REGLA: Verificar token (ALLOWED_TOKEN = USDT) y monto exacto
                        // (MIN_AMOUNT = MAX_AMOUNT = product.price)
                        const isUSDT = tx.tokenSymbol === 'USDT' || tx.token === 'USDT';
                        const isExactAmount = tx.value.toString() === pendingOrder.expected_amount;
                        const isFromBuyer = tx.from.toLowerCase() === pendingOrder.buyer_wallet.toLowerCase();

                        if (!isUSDT) {
                            console.log(`[Reject] Tx ${txHash}: Token incorrecto (No es USDT).`);
                            continue;
                        }

                        if (isFromBuyer && !isExactAmount) {
                            console.log(`[PAYMENT_INVALID] Tx ${txHash}: Monto incorrecto. Esperado ${pendingOrder.expected_amount}, Recibido ${tx.value}.`);
                            continue;
                        }

                        if (isFromBuyer && isUSDT && isExactAmount) {
                            console.log(`¡Pago válido encontrado y verificado on-chain! Hash: ${txHash}`);
                            
                            // Procesada (Idempotencia)
                            processedTransactions.add(txHash);

                            const currentTimestamp = new Date().toISOString();

                            const reservationHash = generarTokenReserva(
                                pendingOrder.order_id,
                                pendingOrder.product_id,
                                tx.from,
                                txHash,
                                currentTimestamp
                            );

                            const verifiedPayment = {
                                order_id: pendingOrder.order_id,
                                product_id: pendingOrder.product_id,
                                amount: pendingOrder.expected_amount,
                                tx_hash: txHash,
                                token_id: "USDT",
                                timestamp: currentTimestamp,
                                buyer_wallet: tx.from,
                                reservation_hash: reservationHash
                            };

                            // Disparamos la reserva al backend
                            await notificarBackend(verifiedPayment);
                        }
                    }

                } catch (error) {
                    console.error("Error leyendo la blockchain o instanciando WDK:", error);
                }
            }

        }, POLLING_INTERVAL);

    } catch (error) {
        console.error(" Error al iniciar el agente:", error);
    }
}

async function notificarBackend(paymentData) {
    try {
        const response = await fetch(WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(paymentData)
        });
        
        if (response.ok) {
            console.log(` Pago notificado al backend: ${paymentData.tx_hash}`);
        } else {
            console.error(" El backend rechazó la notificación.");
        }
    } catch (error) {
        console.error(" Error de conexión con el backend de Karen:", error.message);
    }
}

startAgent();