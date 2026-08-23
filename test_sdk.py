import asyncio
import sys
from tetherto.qvac_sdk import Client, completion, load_model, unload_model
from tetherto.qvac_sdk.models import LLAMA_3_2_1B_INST_Q4_0

def print_progress(p):
    line = f"Descargando {p.percentage:.0f}% ({p.downloaded/1e6:.1f}/{p.total/1e6:.1f} MB)"
    print(line, end="\r" if sys.stderr.isatty() else "\n", file=sys.stderr)
    if p.percentage >= 100:
        print(file=sys.stderr)

async def main():
    async with Client() as client:
        t = client.transport
        try:
            model_id = await load_model(t, model_src=LLAMA_3_2_1B_INST_Q4_0, on_progress=print_progress)
            run = completion(
                t,
                model_id=model_id,
                history=[{"role": "user", "content": "Decime hola en una palabra"}],
            )
            async for event in run.events:
                if event.type == "contentDelta":
                    sys.stdout.write(event.text)
                    sys.stdout.flush()
            print()
            await unload_model(t, model_id)
        except Exception as error:
            print(f"Error: {error}", file=sys.stderr)
            return 1
    return 0

if __name__ == "__main__":
    sys.exit(asyncio.run(main()))