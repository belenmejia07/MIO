import asyncio
import sys
from tetherto.qvac_sdk import Client, completion, load_model, unload_model
from tetherto.qvac_sdk.models import QWEN3_5_2B_MULTIMODAL_Q4_K_M, MMPROJ_QWEN3_5_2B_MULTIMODAL_Q8_0

def print_progress(p):
    print(f"Descargando {p.percentage:.0f}% ({p.downloaded/1e6:.1f}/{p.total/1e6:.1f} MB)", end="\r")

async def main():
    async with Client() as client:
        t = client.transport
        try:
            model_id = await load_model(
                t,
                model_src=QWEN3_5_2B_MULTIMODAL_Q4_K_M,
                model_config={
    "ctx_size": 4096,  # subido de 1024 a 4096
    "projectionModelSrc": MMPROJ_QWEN3_5_2B_MULTIMODAL_Q8_0
},
                on_progress=print_progress
            )
            print(f"\nModelo cargado: {model_id}")

            history = [
                {
                    "role": "user",
                    "content": (
                        "Analiza la imagen. Respondé SOLO con JSON, sin texto adicional, "
                        'con este formato: {"category": string, "color": string, "confidence": number entre 0 y 1}'
                    ),
                    "attachments": [{"path": "test_prenda.jpg"}]
                }
            ]

            run = completion(t, model_id=model_id, history=history, stream=False)
            final = await run.final
            print("Respuesta del modelo:", final.content_text)

            await unload_model(t, model_id)
        except Exception as error:
            print(f"Error: {error}", file=sys.stderr)
            return 1
    return 0

if __name__ == "__main__":
    sys.exit(asyncio.run(main()))