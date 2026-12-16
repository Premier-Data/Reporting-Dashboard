"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";

import {
    getAnalysts,
    getPlatformAnalysts,
    createAnalyst,
    updateAnalystLocation,
    updateAnalystEmail,
    updatePlatformAnalystName,
    mergeAnalysts,
    type AnalystLocation,
    updateHomeComputer,
    updateOfficeComputer,
    renameAnalyst,
    deleteAnalyst,
    deletePlatformAnalyst,
    type Analyst,
    type PlatformAnalyst,
} from "@/lib/api/analysts";

import {
    getComputers,
    type Computer,
} from "@/lib/api/computers";

import { supabase } from "@/lib/supabase";
import { provisionLmsUser } from "@/lib/api/lmsProvision";

import AnalystTable from "./AnalystTable";
import SearchBar from "./SearchBar";
import SummaryCards from "./SummaryCards";
import ReassignComputerModal from "./ReassignComputerModal";
import AddAnalystModal from "./AddAnalystModal";

import { getHubConnection } from "@/lib/signalr";
import { HubConnectionState } from "@microsoft/signalr";
import { UserPlus } from "lucide-react";

type AnalystAffiliations = Record<
    string,
    string[]
>;

export default function AnalystsPage() {

    const [analysts, setAnalysts] =
        useState<Analyst[]>([]);

    // Analysts added via the shared Supabase `analysts` table (platform
    // source of truth). Merged into the displayed list below so newly-added
    // analysts are visible here even though the main list comes from the
    // .NET API.
    const [platformAnalysts, setPlatformAnalysts] =
        useState<PlatformAnalyst[]>([]);

    const [addOpen, setAddOpen] = useState(false);
    // Merge duplicate analysts (source -> target).
    const [mergeOpen, setMergeOpen] = useState(false);
    const [mergeSource, setMergeSource] = useState("");
    const [mergeTarget, setMergeTarget] = useState("");
    const [merging, setMerging] = useState(false);
    const [mergeMsg, setMergeMsg] = useState<string | null>(null);

    const [computers, setComputers] =
        useState<Computer[]>([]);

    const [affiliations, setAffiliations] =
        useState<AnalystAffiliations>({});

    const [search, setSearch] =
        useState("");

    const [loading, setLoading] =
        useState(true);

    const [reassign, setReassign] =
        useState<{
            open: boolean;
            analystId: number;
            computerId: number;
            assignmentType: "Home" | "Office";
            currentAnalyst: string;
            newAnalyst: string;
            computerName: string;
        }>({
            open: false,
            analystId: 0,
            computerId: 0,
            assignmentType: "Office",
            currentAnalyst: "",
            newAnalyst: "",
            computerName: "",
        });

    const [renameModal, setRenameModal] =
        useState<{
            open: boolean;
            analystId: number;
            currentName: string;
            firstName: string;
            lastName: string;
        }>({
            open: false,
            analystId: 0,
            currentName: "",
            firstName: "",
            lastName: "",
        });


    // ==================================================
    // LOAD DATA
    // ==================================================

    const load = useCallback(async () => {

        try {

            // Each source is individually caught so one failure (e.g. the
            // .NET AutoDownload API being unreachable) doesn't blank the whole
            // page — the Supabase platform analysts (and the Location column)
            // still render.
            const [
                analystData,
                computerData,
                affiliationResult,
                platformData,
            ] = await Promise.all([

                getAnalysts().catch((err) => {
                    console.error("Failed loading .NET analysts:", err);
                    return [] as Analyst[];
                }),

                getComputers().catch((err) => {
                    console.error("Failed loading computers:", err);
                    return [] as Awaited<ReturnType<typeof getComputers>>;
                }),

                supabase
                    .from("analyst_team_affiliations")
                    .select(`
                        analyst_name,
                        team_id,
                        teams (
                            team_name
                        )
                    `),

                getPlatformAnalysts().catch((err) => {
                    console.error(
                        "Failed loading platform analysts:",
                        err
                    );
                    return [] as PlatformAnalyst[];
                }),

            ]);


            // ------------------------------------------------
            // CHECK AFFILIATION QUERY
            // ------------------------------------------------

            if (
                affiliationResult.error
            ) {
                // Non-fatal: affiliations just won't show. Don't blank the
                // whole page (which also carries analysts + locations).
                console.error(
                    "Failed loading affiliations:",
                    affiliationResult.error
                );
            }


            // ------------------------------------------------
            // SORT COMPUTERS
            // ------------------------------------------------

            computerData.sort(
                (a, b) =>
                    a.computerName.localeCompare(
                        b.computerName
                    )
            );


            // ------------------------------------------------
            // BUILD AFFILIATION MAP
            // ------------------------------------------------

            const affiliationMap:
                AnalystAffiliations = {};


            for (
                const row of
                affiliationResult.data ?? []
            ) {

                const analystName =
                    row.analyst_name
                        ?.trim()
                        .toLowerCase();


                const teamData =
                    Array.isArray(row.teams)
                        ? row.teams[0]
                        : row.teams;


                const teamName =
                    teamData?.team_name;


                if (
                    !analystName ||
                    !teamName
                ) {
                    continue;
                }


                if (
                    !affiliationMap[
                        analystName
                    ]
                ) {

                    affiliationMap[
                        analystName
                    ] = [];

                }


                if (
                    !affiliationMap[
                        analystName
                    ].includes(teamName)
                ) {

                    affiliationMap[
                        analystName
                    ].push(teamName);

                }

            }


            // ------------------------------------------------
            // SORT TEAM NAMES
            // ------------------------------------------------

            Object.keys(
                affiliationMap
            ).forEach(
                analystName => {

                    affiliationMap[
                        analystName
                    ].sort(
                        (a, b) =>
                            a.localeCompare(b)
                    );

                }
            );


            setAnalysts(
                analystData
            );

            setPlatformAnalysts(
                platformData
            );

            setComputers(
                computerData
            );

            setAffiliations(
                affiliationMap
            );

        }
        catch (error) {

            console.error(
                "Failed loading analysts:",
                error
            );

        }
        finally {

            setLoading(false);

        }

    }, []);


    // ==================================================
    // INITIAL LOAD + SIGNALR
    // ==================================================

    useEffect(() => {

        load();

        const hubConnection =
            getHubConnection();


        const handleRefresh =
            async () => {

                console.log(
                    "Refreshing analysts after computer assignment"
                );

                await load();

            };


        hubConnection.off(
            "RefreshOperations",
            handleRefresh
        );

        hubConnection.on(
            "RefreshOperations",
            handleRefresh
        );


        const startSignalR =
            async () => {

                try {

                    if (
                        hubConnection.state ===
                        HubConnectionState.Disconnected
                    ) {

                        await hubConnection.start();

                        console.log(
                            "Analysts SignalR connected"
                        );

                    }

                }
                catch (error) {

                    console.error(
                        "Analysts SignalR connection failed:",
                        error
                    );

                }

            };


        startSignalR();


        return () => {

            hubConnection.off(
                "RefreshOperations",
                handleRefresh
            );

        };

    }, [load]);


    // ==================================================
    // FILTER ANALYSTS
    // ==================================================

    // Merge the .NET analyst list with any Supabase-added platform analysts
    // that aren't already present (matched by name, case-insensitively).
    // Platform-only analysts have no computer records yet, so they show with
    // a negative id and empty computer assignments.
    const mergedAnalysts: Analyst[] = (() => {
        const seen = new Set(
            analysts.map((a) => a.name.trim().toLowerCase())
        );
        const extras: Analyst[] = platformAnalysts
            .filter((p) => !seen.has(p.name.trim().toLowerCase()))
            .map((p) => ({
                id: -p.id,
                name: p.name,
                email: p.email,
                homeComputer: null,
                officeComputer: null,
            }));
        return [...analysts, ...extras].sort((a, b) =>
            a.name.localeCompare(b.name)
        );
    })();

    const filteredAnalysts =
        mergedAnalysts.filter(
            analyst => {

                const analystTeams =
                    affiliations[
                        analyst.name
                            .trim()
                            .toLowerCase()
                    ] ?? [];


                const searchText = `
                    ${analyst.name}
                    ${analyst.email ?? ""}
                    ${analyst.homeComputer?.computerName ?? ""}
                    ${analyst.officeComputer?.computerName ?? ""}
                    ${analystTeams.join(" ")}
                `.toLowerCase();


                return searchText.includes(
                    search.toLowerCase()
                );

            }
        );


    // ==================================================
    // ASSIGNED COMPUTER COUNT
    // ==================================================

    const assignedCount =
        mergedAnalysts.filter(
            analyst =>
                analyst.homeComputer ||
                analyst.officeComputer
        ).length;


    // ==================================================
    // OPEN REASSIGN MODAL
    // ==================================================

    function openReassignModal(
        error: any,
        analystId: number,
        computerId: number
    ) {

        setReassign({

            open: true,

            analystId,

            computerId,

            assignmentType:
                error.assignmentType === "Home"
                    ? "Home"
                    : "Office",

            currentAnalyst:
                error.currentAnalyst ?? "",

            newAnalyst:
                error.newAnalyst ?? "",

            computerName:
                error.computerName ?? "",

        });

    }


    // ==================================================
    // HOME COMPUTER
    // ==================================================

    async function changeHomeComputer(
        analystId: number,
        value: string
    ) {

        const computerId =
            value === ""
                ? null
                : Number(value);


        try {

            await updateHomeComputer(
                analystId,
                computerId
            );

            await load();

        }
        catch (error: any) {

            if (
                computerId === null
            ) {

                console.error(
                    "Failed clearing home computer:",
                    error
                );

                alert(
                    error?.message ||
                    "Failed clearing home computer"
                );

                return;

            }


            if (
                error?.requiresConfirmation === true
            ) {

                openReassignModal(
                    error,
                    analystId,
                    computerId
                );

                return;

            }


            console.error(
                "Failed updating home computer:",
                error
            );

            alert(
                error?.message ||
                "Failed updating home computer"
            );

        }

    }


    // ==================================================
    // OFFICE COMPUTER
    // ==================================================

    async function changeOfficeComputer(
        analystId: number,
        value: string
    ) {

        const computerId =
            value === ""
                ? null
                : Number(value);


        try {

            await updateOfficeComputer(
                analystId,
                computerId
            );

            await load();

        }
        catch (error: any) {

            if (
                computerId === null
            ) {

                console.error(
                    "Failed clearing office computer:",
                    error
                );

                alert(
                    error?.message ||
                    "Failed clearing office computer"
                );

                return;

            }


            if (
                error?.requiresConfirmation === true
            ) {

                openReassignModal(
                    error,
                    analystId,
                    computerId
                );

                return;

            }


            console.error(
                "Failed updating office computer:",
                error
            );

            alert(
                error?.message ||
                "Failed updating office computer"
            );

        }

    }


    // ==================================================
    // LOCATION
    // ==================================================

    // name (lowercased) -> location, from the Supabase platform analysts.
    const locationByName = useMemo(() => {
        const m = new Map<string, AnalystLocation>();
        for (const p of platformAnalysts) {
            if (p.location) m.set(p.name.trim().toLowerCase(), p.location);
        }
        return m;
    }, [platformAnalysts]);

    // Set/clear an analyst's location. Location lives on the Supabase
    // `analysts` table, so if this analyst isn't there yet (e.g. a .NET- or
    // Deputy-only name), create the row first, then set the location.
    async function changeLocation(
        analystName: string,
        location: AnalystLocation | ""
    ) {
        const key = analystName.trim().toLowerCase();
        try {
            let record = platformAnalysts.find(
                (p) => p.name.trim().toLowerCase() === key
            );
            if (!record) {
                // No Supabase row yet — create one so location can be stored.
                record = await createAnalyst(analystName.trim(), null, null);
            }
            await updateAnalystLocation(record.id, location || null);
            await load();
        } catch (error: any) {
            console.error("Failed updating location:", error);
            alert(error?.message || "Failed updating location");
        }
    }


    // ==================================================
    // CONFIRM REASSIGN
    // ==================================================

    async function confirmReassign() {

        if (
            reassign.assignmentType ===
            "Home"
        ) {

            await updateHomeComputer(
                reassign.analystId,
                reassign.computerId,
                true
            );

        }
        else {

            await updateOfficeComputer(
                reassign.analystId,
                reassign.computerId,
                true
            );

        }


        setReassign(
            current => ({
                ...current,
                open: false,
            })
        );


        await load();

    }


    // ==================================================
    // RENAME ANALYST
    // ==================================================

    // Set/change an analyst's email (prompt-based). Saves to the shared
    // analysts table (by name), then reloads so the table + invite button
    // reflect the new email.
    async function handleEditEmail(analyst: {
        name: string;
        email?: string | null;
    }) {
        const next = window.prompt(
            `Email for ${analyst.name}:`,
            analyst.email ?? ""
        );
        if (next === null) return; // cancelled
        const trimmed = next.trim();
        // Light validation: allow empty (clears it) or a basic email shape.
        if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
            alert("That doesn't look like a valid email address.");
            return;
        }
        try {
            await updateAnalystEmail(analyst.name, trimmed || null);
            await load();
        } catch (err) {
            alert(
                err instanceof Error
                    ? err.message
                    : "Failed to update email."
            );
        }
    }

    // Send an LMS invite to an analyst (provision/invite them into the
    // training LMS). Requires an email; analysts map to the LMS learner role.
    async function handleInvite(analyst: {
        id: number;
        name: string;
        email?: string | null;
    }) {
        const email = analyst.email?.trim();
        if (!email) {
            alert("This analyst has no email — add one before inviting.");
            return;
        }
        const res = await provisionLmsUser({
            email,
            fullName: analyst.name,
            role: "analyst",
        });
        if (res.ok) {
            alert(
                res.status === "exists"
                    ? `${analyst.name} already has an LMS account (role synced).`
                    : `LMS invite sent to ${email}.`
            );
        } else {
            alert(`Could not send LMS invite: ${res.error}`);
        }
    }

    function openRenameModal(
        analystId: number,
        currentName: string
    ) {
        const parts = currentName.trim().split(/\s+/);
        const firstName = parts[0] ?? "";
        const lastName = parts.slice(1).join(" ") ?? "";

        setRenameModal({
            open: true,
            analystId,
            currentName,
            firstName,
            lastName,
        });
    }

    async function handleDelete(analystId: number) {
        const analyst = mergedAnalysts.find((a) => a.id === analystId);
        if (!analyst) return;

        if (
            !window.confirm(
                `Delete ${analyst.name}? This permanently removes the analyst and can't be undone.`
            )
        )
            return;

        try {
            // Supabase first: it refuses (without deleting) when the analyst
            // has accuracy checks or team affiliations.
            await deletePlatformAnalyst(analyst.name);
            // Positive ids are .NET records; negative ids are platform-only.
            if (analystId > 0) await deleteAnalyst(analystId);
            await load();
        } catch (err: any) {
            alert(err?.message || "Failed deleting analyst");
        }
    }

    async function confirmRename() {
        const newName = [
            renameModal.firstName.trim(),
            renameModal.lastName.trim(),
        ]
            .filter(Boolean)
            .join(" ");
        try {
            // Update the .NET analyst record (positive ids only — platform-only
            // rows have synthetic negative ids the .NET API doesn't know).
            if (renameModal.analystId > 0) {
                await renameAnalyst(
                    renameModal.analystId,
                    renameModal.firstName.trim() || undefined,
                    renameModal.lastName.trim() || undefined
                );
            }

            // Also update the SUPABASE analysts name — this is what accuracy
            // checks match on, so keeping it in sync fixes name-mismatch issues
            // (e.g. "Will" -> "William"). Non-fatal if it fails.
            if (newName && newName !== renameModal.currentName.trim()) {
                try {
                    await updatePlatformAnalystName(
                        renameModal.currentName,
                        newName
                    );
                } catch (e: any) {
                    console.error("Failed syncing platform analyst name:", e);
                }
            }

            setRenameModal(curr => ({ ...curr, open: false }));
            await load();
        } catch (err: any) {
            alert(err?.message || "Failed renaming analyst");
        }
    }

    async function confirmMerge() {
        if (!mergeSource || !mergeTarget) {
            setMergeMsg("Pick both a duplicate and the analyst to keep.");
            return;
        }
        if (mergeSource === mergeTarget) {
            setMergeMsg("Pick two different analysts.");
            return;
        }
        setMerging(true);
        setMergeMsg(null);
        try {
            const res = await mergeAnalysts(mergeSource, mergeTarget);
            setMergeMsg(
                `Merged "${mergeSource}" into "${mergeTarget}". ` +
                    `${res.checksReassigned} check${
                        res.checksReassigned === 1 ? "" : "s"
                    } reassigned.`
            );
            setMergeSource("");
            setMergeTarget("");
            await load();
        } catch (err: any) {
            setMergeMsg(err?.message || "Failed to merge analysts.");
        } finally {
            setMerging(false);
        }
    }


    // ==================================================
    // LOADING
    // ==================================================

    if (loading) {

        return (
            <div className="
                min-h-screen
                bg-gray-100
                p-8
            ">
                Loading analysts...
            </div>
        );

    }


    // ==================================================
    // PAGE
    // ==================================================

    return (

        <div className="
            min-h-screen
            bg-gray-100
            p-8
        ">

            <div className="
                mb-6
                flex
                items-center
                justify-between
            ">

                <div>

                    <h1 className="
                        text-3xl
                        font-bold
                        text-gray-900
                    ">
                        Analyst Management
                    </h1>

                    <p className="
                        mt-1
                        text-gray-600
                    ">
                        Manage analysts, affiliated
                        teams and download computers.
                    </p>

                </div>


                <div className="flex items-center gap-2">

                    <button
                        onClick={() => setAddOpen(true)}
                        className="
                            inline-flex
                            items-center
                            gap-1.5
                            rounded-lg
                            bg-blue-600
                            px-4
                            py-2
                            font-medium
                            text-white
                            hover:bg-blue-700
                        "
                    >
                        <UserPlus size={16} /> Add analyst
                    </button>

                    <button
                        onClick={() => {
                            setMergeMsg(null);
                            setMergeOpen(true);
                        }}
                        className="
                            inline-flex
                            items-center
                            gap-1.5
                            rounded-lg
                            border
                            border-slate-300
                            bg-white
                            px-4
                            py-2
                            font-medium
                            text-slate-700
                            hover:bg-slate-50
                        "
                    >
                        Merge
                    </button>

                    <Link
                        href="/fixtures"
                        className="
                            rounded-lg
                            border
                            border-slate-300
                            bg-white
                            px-4
                            py-2
                            font-medium
                            text-slate-700
                            hover:bg-slate-50
                        "
                    >
                        Back to Fixtures
                    </Link>

                </div>

            </div>


            <SummaryCards
                total={
                    mergedAnalysts.length
                }
                assigned={
                    assignedCount
                }
            />


            <SearchBar
                value={search}
                onChange={setSearch}
            />


            <AnalystTable
                analysts={
                    filteredAnalysts
                }
                computers={
                    computers
                }
                affiliations={
                    affiliations
                }
                locationByName={
                    locationByName
                }
                onLocationChange={
                    changeLocation
                }
                onHomeComputerChange={
                    changeHomeComputer
                }
                onOfficeComputerChange={
                    changeOfficeComputer
                }
                onDelete={handleDelete}
                onRename={openRenameModal}
                onInvite={handleInvite}
                onEditEmail={handleEditEmail}
            />


            <ReassignComputerModal
                open={
                    reassign.open
                }
                computerName={
                    reassign.computerName
                }
                currentAnalyst={
                    reassign.currentAnalyst
                }
                newAnalyst={
                    reassign.newAnalyst
                }
                onCancel={() =>
                    setReassign(
                        current => ({
                            ...current,
                            open: false,
                        })
                    )
                }
                onConfirm={
                    confirmReassign
                }
            />


            <AddAnalystModal
                open={addOpen}
                onClose={() => setAddOpen(false)}
                onSaved={load}
            />

            {/* MERGE MODAL */}
            {mergeOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                    onClick={() => setMergeOpen(false)}
                >
                    <div
                        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 className="mb-1 text-lg font-bold text-slate-900">
                            Merge analysts
                        </h2>
                        <p className="mb-4 text-xs text-slate-500">
                            Combine a duplicate into the analyst you want to
                            keep. The duplicate&apos;s checks, team affiliations
                            and location move to the kept analyst, then the
                            duplicate is removed.
                        </p>

                        <label className="mb-1 block text-xs font-medium text-slate-500">
                            Duplicate to remove
                        </label>
                        <select
                            value={mergeSource}
                            onChange={(e) => setMergeSource(e.target.value)}
                            className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                        >
                            <option value="">Select analyst…</option>
                            {mergedAnalysts.map((a) => (
                                <option key={`s-${a.id}`} value={a.name}>
                                    {a.name}
                                </option>
                            ))}
                        </select>

                        <label className="mb-1 block text-xs font-medium text-slate-500">
                            Keep (merge into)
                        </label>
                        <select
                            value={mergeTarget}
                            onChange={(e) => setMergeTarget(e.target.value)}
                            className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                        >
                            <option value="">Select analyst…</option>
                            {mergedAnalysts
                                .filter((a) => a.name !== mergeSource)
                                .map((a) => (
                                    <option key={`t-${a.id}`} value={a.name}>
                                        {a.name}
                                    </option>
                                ))}
                        </select>

                        {mergeMsg && (
                            <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                                {mergeMsg}
                            </p>
                        )}

                        <div className="flex gap-3">
                            <button
                                onClick={() => setMergeOpen(false)}
                                className="flex-1 rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                            >
                                Close
                            </button>
                            <button
                                onClick={confirmMerge}
                                disabled={
                                    merging || !mergeSource || !mergeTarget
                                }
                                className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:bg-slate-300"
                            >
                                {merging ? "Merging…" : "Merge"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* RENAME MODAL */}
            {renameModal.open && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
                    onClick={() => setRenameModal(c => ({ ...c, open: false }))}
                >
                    <div
                        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
                        onClick={e => e.stopPropagation()}
                    >
                        <h3 className="mb-4 text-lg font-bold text-gray-900">
                            Rename Analyst
                        </h3>

                        <div className="mb-3">
                            <label className="mb-1 block text-sm font-medium text-gray-700">
                                First Name
                            </label>
                            <input
                                type="text"
                                value={renameModal.firstName}
                                onChange={e =>
                                    setRenameModal(c => ({
                                        ...c,
                                        firstName: e.target.value,
                                    }))
                                }
                                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none"
                                autoFocus
                            />
                        </div>

                        <div className="mb-5">
                            <label className="mb-1 block text-sm font-medium text-gray-700">
                                Last Name
                            </label>
                            <input
                                type="text"
                                value={renameModal.lastName}
                                onChange={e =>
                                    setRenameModal(c => ({
                                        ...c,
                                        lastName: e.target.value,
                                    }))
                                }
                                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none"
                            />
                        </div>

                        <div className="flex gap-3">
                            <button
                                onClick={() => setRenameModal(c => ({ ...c, open: false }))}
                                className="flex-1 rounded-lg border border-gray-300 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={confirmRename}
                                disabled={
                                    !renameModal.firstName.trim() &&
                                    !renameModal.lastName.trim()
                                }
                                className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:bg-gray-300"
                            >
                                Save
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>

    );

}