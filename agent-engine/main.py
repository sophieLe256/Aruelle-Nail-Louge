"""Entry point for the agent engine."""


import asyncio
from dotenv import load_dotenv

load_dotenv()

from agents import Runner
from openai import RateLimitError, APIConnectionError
from salon_agents.orchestrator import orchestrator


async def main():

    print("\n" + "=" * 45)
    print("        AURELLE NAIL LOUNGE")
    print("           AI Concierge")
    print("=" * 45)

    greeting = (
        "Hi there! Welcome to Aurelle Nail Lounge. "
        "How can I help you today?"
    )

    print(f"\nAurelle: {greeting}")

    history = [
        {
            "role": "assistant",
            "content": greeting
        }
    ]

    while True:

        message = input("\nCustomer: ").strip()

        if message.lower() in ["exit", "quit", "bye"]:
            print(
                "\nAurelle: Thank you for visiting! "
                "Have a wonderful day!"
            )
            break

        if not message:
            continue

        if message.lower() == "reset":
            history = [
                {
                    "role": "assistant",
                    "content": greeting
                }
            ]
            print(f"\nAurelle: {greeting}")
            continue

        request_history = history + [
            {
                "role": "user",
                "content": message
            }
        ]

        try:
            result = await Runner.run(
                orchestrator,
                input=request_history,
                max_turns=8
            )

            history = result.to_input_list()

            print(f"\nAurelle: {result.final_output}")

        except RateLimitError:
            print(
                "\nSystem: API credits or usage limit "
                "reached. Please check your billing."
            )
            break

        except APIConnectionError:
            print(
                "\nAurelle: I'm having a little trouble "
                "connecting right now. Please try again."
            )

        except Exception as error:
            print(
                "\nAurelle: Sorry, something went wrong. "
                "Could you please try again?"
            )
            print(f"Debug: {type(error).__name__}")


if __name__ == "__main__":
    asyncio.run(main())
