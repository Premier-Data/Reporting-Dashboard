"use client";
"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, Loader2, AtSign } from "lucide-react";
import type { Computer } from "@/lib/api/computers";
import {
    ANALYST_LOCATIONS,
    type AnalystLocation,
} from "@/lib/api/analysts";

interface AssignedComputer {
    id: number;
    computerName: string;
}

interface Analyst {
    id: number;
    name: string;
    email?: string | null;

    homeComputer: AssignedComputer | null;
    officeComputer: AssignedComputer | null;
}

type AnalystAffiliations = Record<
    string,
    string[]
>;

type Props = {
    analysts: Analyst[];

    computers: Computer[];

    affiliations: AnalystAffiliations;

    /** name (lowercased) -> location, for the editable Location column. */
    locationByName: Map<string, AnalystLocation>;

    onLocationChange: (
        analystName: string,
        location: AnalystLocation | ""
    ) => void;

    onHomeComputerChange: (
        analystId: number,
        computerId: string
    ) => void;

    onOfficeComputerChange: (
        analystId: number,
        computerId: string
    ) => void;

    onDelete: (
        analystId: number
    ) => void;

    onRename: (
        analystId: number,
        currentName: string
    ) => void;

    /** Send an LMS invite to this analyst (requires an email). */
    onInvite: (analyst: Analyst) => void | Promise<void>;

    /** Set/change this analyst's email. */
    onEditEmail: (analyst: Analyst) => void | Promise<void>;
};

export default function AnalystTable({
    analysts,
    computers,
    affiliations,
    locationByName,
    onLocationChange,
    onHomeComputerChange,
    onOfficeComputerChange,
    onDelete,
    onRename,
    onInvite,
    onEditEmail,
}: Props) {

    // Per-row "sending invite" state, keyed by analyst id.
    const [invitingId, setInvitingId] = useState<number | null>(null);

    async function handleInvite(analyst: Analyst) {
        setInvitingId(analyst.id);
        try {
            await onInvite(analyst);
        } finally {
            setInvitingId(null);
        }
    }

    const assignedHomeComputerIds =
        new Set(
            analysts
                .filter(
                    analyst =>
                        analyst.homeComputer
                )
                .map(
                    analyst =>
                        analyst.homeComputer!.id
                )
        );


    return (

        <div className="
            overflow-hidden
            rounded-lg
            bg-white
            shadow
        ">

            <table className="
                min-w-full
                table-fixed
            ">

                <thead className="
                    bg-gray-800
                    text-white
                ">

                    <tr>

                        <th className="
                            w-[25%]
                            p-3
                            text-left
                        ">
                            Analyst
                        </th>


                        <th className="
                            w-[24%]
                            p-3
                            text-left
                        ">
                            Affiliated Teams
                        </th>


                        <th className="
                            w-40
                            p-3
                            text-left
                        ">
                            Location
                        </th>


                        <th className="
                            w-56
                            p-3
                            text-left
                        ">
                            Home Computer
                        </th>


                        <th className="
                            w-56
                            p-3
                            text-left
                        ">
                            Office Computer
                        </th>


                        <th className="
                            w-44
                            p-3
                            text-center
                        ">
                            Actions
                        </th>

                    </tr>

                </thead>


                <tbody>

                    {analysts.map(
                        analyst => {

                            const initials =
                                analyst.name
                                    .split(" ")
                                    .map(
                                        part =>
                                            part[0]
                                    )
                                    .join("")
                                    .substring(0, 2)
                                    .toUpperCase();


                            const analystAffiliations =
                                affiliations[
                                    analyst.name
                                        .trim()
                                        .toLowerCase()
                                ] ?? [];


                            return (

                                <tr
                                    key={analyst.id}
                                    className="
                                        border-b
                                        odd:bg-white
                                        even:bg-gray-50
                                        hover:bg-blue-50
                                    "
                                >

                                    {/* ANALYST */}

                                    <td className="
                                        px-4
                                        py-2
                                    ">

                                        <div className="
                                            flex
                                            items-center
                                            gap-2
                                        ">

                                            <div className="
                                                flex
                                                h-8
                                                w-8
                                                shrink-0
                                                items-center
                                                justify-center
                                                rounded-full
                                                bg-blue-600
                                                text-xs
                                                font-bold
                                                text-white
                                            ">
                                                {initials}
                                            </div>


                                            <div className="
                                                min-w-0
                                                leading-tight
                                            ">

                                                <div className="
                                                    truncate
                                                    font-medium
                                                    text-blue-600
                                                    hover:text-blue-800
                                                    hover:underline
                                                ">
                                                    <Link href={`/analyst-profile?analyst=${encodeURIComponent(analyst.name)}`}>
                                                        {analyst.name}
                                                    </Link>
                                                </div>

                                                <div className="
                                                    truncate
                                                    text-xs
                                                    text-gray-600
                                                ">
                                                    {
                                                        analyst.email ??
                                                        ""
                                                    }
                                                </div>

                                            </div>

                                        </div>

                                    </td>


                                    {/* AFFILIATED TEAMS */}

                                    <td className="
                                        px-4
                                        py-2
                                    ">

                                        {analystAffiliations.length === 0 ? (

                                            <span className="
                                                text-sm
                                                text-gray-600
                                            ">
                                                None
                                            </span>

                                        ) : (

                                            <div className="
                                                flex
                                                flex-wrap
                                                gap-1.5
                                            ">

                                                {analystAffiliations.map(
                                                    team => (

                                                        <span
                                                            key={
                                                                team
                                                            }
                                                            className="
                                                                rounded-full
                                                                bg-blue-50
                                                                px-2.5
                                                                py-1
                                                                text-xs
                                                                font-medium
                                                                text-blue-700
                                                            "
                                                        >
                                                            {team}
                                                        </span>

                                                    )
                                                )}

                                            </div>

                                        )}

                                    </td>


                                    {/* LOCATION */}

                                    <td className="p-4">

                                        <select
                                            value={
                                                locationByName.get(
                                                    analyst.name
                                                        .trim()
                                                        .toLowerCase()
                                                ) ?? ""
                                            }
                                            onChange={event =>
                                                onLocationChange(
                                                    analyst.name,
                                                    event.target.value as
                                                        | AnalystLocation
                                                        | ""
                                                )
                                            }
                                            className="
                                                w-36
                                                rounded-lg
                                                border
                                                border-gray-300
                                                bg-white
                                                px-3
                                                py-2
                                                text-gray-900
                                            "
                                        >

                                            <option value="">
                                                —
                                            </option>

                                            {ANALYST_LOCATIONS.map(
                                                loc => (
                                                    <option
                                                        key={loc}
                                                        value={loc}
                                                    >
                                                        {loc}
                                                    </option>
                                                )
                                            )}

                                        </select>

                                    </td>


                                    {/* HOME COMPUTER */}

                                    <td className="p-4">

                                        <select
                                            value={
                                                analyst
                                                    .homeComputer
                                                    ?.id ?? ""
                                            }
                                            onChange={event =>
                                                onHomeComputerChange(
                                                    analyst.id,
                                                    event.target.value
                                                )
                                            }
                                            className="
                                                w-52
                                                rounded-lg
                                                border
                                                border-gray-300
                                                bg-white
                                                px-3
                                                py-2
                                                text-gray-900
                                            "
                                        >

                                            <option value="">
                                                Unassigned
                                            </option>


                                            {computers
                                                .filter(
                                                    computer =>
                                                        !assignedHomeComputerIds.has(
                                                            computer.id
                                                        ) ||
                                                        computer.id ===
                                                            analyst
                                                                .homeComputer
                                                                ?.id
                                                )
                                                .map(
                                                    computer => (

                                                        <option
                                                            key={
                                                                computer.id
                                                            }
                                                            value={
                                                                computer.id
                                                            }
                                                        >
                                                            {
                                                                computer.computerName
                                                            }
                                                        </option>

                                                    )
                                                )}

                                        </select>

                                    </td>


                                    {/* OFFICE COMPUTER */}

                                    <td className="p-4">

                                        <select
                                            value={
                                                analyst
                                                    .officeComputer
                                                    ?.id ?? ""
                                            }
                                            onChange={event =>
                                                onOfficeComputerChange(
                                                    analyst.id,
                                                    event.target.value
                                                )
                                            }
                                            className="
                                                w-52
                                                rounded-lg
                                                border
                                                border-gray-300
                                                bg-white
                                                px-3
                                                py-2
                                                text-gray-900
                                            "
                                        >

                                            <option value="">
                                                Unassigned
                                            </option>


                                            {computers.map(
                                                computer => (

                                                    <option
                                                        key={
                                                            computer.id
                                                        }
                                                        value={
                                                            computer.id
                                                        }
                                                    >
                                                        {
                                                            computer.computerName
                                                        }
                                                    </option>

                                                )
                                            )}

                                        </select>

                                    </td>


                                    {/* ACTIONS */}

                                    <td className="
                                        whitespace-nowrap
                                        text-center
                                    ">

                                        <button
                                            onClick={() =>
                                                onRename(
                                                    analyst.id,
                                                    analyst.name
                                                )
                                            }
                                            className="
                                                rounded-lg
                                                p-2
                                                text-blue-600
                                                hover:bg-blue-50
                                            "
                                            title="Rename Analyst"
                                        >
                                            ✏️
                                        </button>

                                        <button
                                            onClick={() =>
                                                onEditEmail(analyst)
                                            }
                                            className="
                                                rounded-lg
                                                p-2
                                                text-slate-600
                                                hover:bg-slate-100
                                            "
                                            title={
                                                analyst.email
                                                    ? `Edit email (${analyst.email})`
                                                    : "Set email"
                                            }
                                        >
                                            <AtSign size={16} />
                                        </button>

                                        <button
                                            onClick={() =>
                                                handleInvite(analyst)
                                            }
                                            disabled={
                                                !analyst.email ||
                                                invitingId === analyst.id
                                            }
                                            className="
                                                rounded-lg
                                                p-2
                                                text-emerald-600
                                                hover:bg-emerald-50
                                                disabled:cursor-not-allowed
                                                disabled:text-slate-400
                                                disabled:hover:bg-transparent
                                            "
                                            title={
                                                analyst.email
                                                    ? `Send LMS invite to ${analyst.email}`
                                                    : "Add an email to send an LMS invite"
                                            }
                                        >
                                            {invitingId === analyst.id ? (
                                                <Loader2
                                                    size={16}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <Mail size={16} />
                                            )}
                                        </button>

                                        <button
                                            onClick={() =>
                                                onDelete(
                                                    analyst.id
                                                )
                                            }
                                            className="
                                                rounded-lg
                                                p-2
                                                text-red-600
                                                hover:bg-red-50
                                            "
                                            title="Delete Analyst"
                                        >
                                            🗑️
                                        </button>

                                    </td>

                                </tr>

                            );

                        }
                    )}

                </tbody>

            </table>

        </div>

    );
}