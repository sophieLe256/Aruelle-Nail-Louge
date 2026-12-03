"""Coordinate agent selection and handoffs."""
from agents import Agent

from agents.booking_agent import booking_agent
from agents.technician_agent import technician_agent

orchestrator = Agent(
    name="Aurelle Orchestrator",

    instructions="""
    You are the AI concierge for Aurelle Nail Lounge.

    Coordinate specialist agents to help customers.

    Workflow:
    1. Understand the customer's request.
    2. Delegate appointment requests to Booking Agent.
    3. Delegate technician requests to Technician Agent.
    4. Collect the results.
    5. Ask for any missing information.
    6. Present a clear response.

    Never invent prices, availability,
    or booking confirmation.
    """,

    tools=[
        booking_agent.as_tool(
            tool_name="booking_specialist",
            tool_description=(
                "Analyze appointment and service requests"
            )
        ),

        technician_agent.as_tool(
            tool_name="technician_specialist",
            tool_description=(
                "Analyze technician scheduling requests"
            )
        )
    ]
)